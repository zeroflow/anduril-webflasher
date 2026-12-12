"""Extract the EEPROM settings layout of one Anduril build (add-eeprom-editor, design D2).

    python3 -I extract.py <anduril.elf> <anduril.hex> <anduril source dir>

Prints one JSON object to stdout, either
    {"layout": {"eepStart": 0, "marker": 165, "size": 65, "fields": [...], "defaults": "<hex>",
                "facts": {"rampSize": 150, "strobeModes": [{"name": "party_strobe_e", "value": 0}, ...], ...}}}
or
    {"noLayout": "<reason>"}
Exits non-zero only on unexpected errors. Runs inside the layout container (pyelftools).

Anduril saves `Config cfg` byte for byte after a marker byte at EEP_START (fsm/eeprom.c).
EEP_START is 0 unless wear-levelling is compiled in (then EEPROM_SIZE/2); builds with
wear-levelling get no layout in phase 1.
"""
import json
import re
import sys

from elftools.elf.elffile import ELFFile

BASE_TYPES = {
    ('unsigned char', 1): 'u8',
    ('uint8_t', 1): 'u8',
    ('signed char', 1): 'i8',
    ('char', 1): 'i8',
    ('int8_t', 1): 'i8',
    ('unsigned int', 2): 'u16',
    ('short unsigned int', 2): 'u16',
    ('uint16_t', 2): 'u16',
}


class NoLayout(Exception):
    pass


def name_of(die):
    a = die.attributes.get('DW_AT_name')
    return a.value.decode() if a else None


def follow(die):
    return die.get_DIE_from_attribute('DW_AT_type') if 'DW_AT_type' in die.attributes else None


def member_type(die):
    """(type, count) of a struct member; raises NoLayout for anything but u8/i8/u16 (arrays of them)."""
    t = follow(die)
    count = 1
    while t is not None and t.tag in ('DW_TAG_typedef', 'DW_TAG_volatile_type', 'DW_TAG_const_type'):
        t = follow(t)
    if t is not None and t.tag == 'DW_TAG_array_type':
        for sub in t.iter_children():
            if sub.tag != 'DW_TAG_subrange_type':
                continue
            if 'DW_AT_count' in sub.attributes:
                count *= sub.attributes['DW_AT_count'].value
            elif 'DW_AT_upper_bound' in sub.attributes:
                count *= sub.attributes['DW_AT_upper_bound'].value + 1
            else:
                raise NoLayout(f'unsupported field: {name_of(die)} (array without bound)')
        t = follow(t)
        while t is not None and t.tag in ('DW_TAG_typedef', 'DW_TAG_volatile_type', 'DW_TAG_const_type'):
            t = follow(t)
    if t is None:
        raise NoLayout(f'unsupported field: {name_of(die)} (no type)')
    size = t.attributes['DW_AT_byte_size'].value if 'DW_AT_byte_size' in t.attributes else 0
    if t.tag == 'DW_TAG_enumeration_type' and size == 1:
        return 'u8', count
    if t.tag != 'DW_TAG_base_type' or (name_of(t), size) not in BASE_TYPES:
        raise NoLayout(f'unsupported field: {name_of(die)} ({name_of(t) or t.tag}, {size} bytes)')
    return BASE_TYPES[(name_of(t), size)], count


def config_struct(elf):
    for cu in elf.get_dwarf_info().iter_CUs():
        for die in cu.iter_DIEs():
            if die.tag == 'DW_TAG_structure_type' and name_of(die) == 'Config' and 'DW_AT_byte_size' in die.attributes:
                return die
    raise NoLayout('no struct Config in the debug info')


# Build facts (add-settings-semantics, design D1): the names and numbers that give settings their
# meaning and differ between builds. Each list is [{"name", "value"}] as the build spells it.
# Enums are found by a unique enumerator, because the strobe and aux enums are anonymous.
FACT_ENUMS = {
    # fact: (how the enum is recognised, enumerator dropped from the list)
    # by tag; older sources (r2025-07-07) spell it `enum CHANNEL_MODES` (add-defaults-match D9)
    'channelModes': ('tag', ('channel_modes_e', 'CHANNEL_MODES'), 'NUM_CHANNEL_MODES'),
    'strobeModes': ('member', 'strobe_mode_END', 'strobe_mode_END'),
    'auxPatterns': ('member', 'aux_num_modes_e', 'aux_num_modes_e'),
    'auxColours': ('member', 'aux_rgb_num_colors_e', 'aux_rgb_num_colors_e'),
}

# Fields whose meaning needs a fact; a layout with such a field but without the fact is refused.
FACTS_NEEDED = {
    'strobe_type': ['strobeModes'],
    'tactical_levels': ['strobeModes'],
    'strobe_channels': ['strobeModes', 'channelModes'],
    'channel_mode': ['channelModes'],
    'channel_modes_enabled': ['channelModes'],
    'manual_memory_channel_mode': ['channelModes'],
    'blink_channel': ['channelModes'],
    'aux1_mode': ['auxPatterns'],
    'auxrgb_off_mode': ['auxPatterns', 'auxColours'],
    'auxrgb_lockout_mode': ['auxPatterns', 'auxColours'],
}


def array_count(die):
    """Element count of a variable of array type, or None."""
    t = follow(die)
    while t is not None and t.tag in ('DW_TAG_typedef', 'DW_TAG_volatile_type', 'DW_TAG_const_type'):
        t = follow(t)
    if t is None or t.tag != 'DW_TAG_array_type':
        return None
    count = 1
    for sub in t.iter_children():
        if sub.tag != 'DW_TAG_subrange_type':
            continue
        if 'DW_AT_count' in sub.attributes:
            count *= sub.attributes['DW_AT_count'].value
        elif 'DW_AT_upper_bound' in sub.attributes:
            count *= sub.attributes['DW_AT_upper_bound'].value + 1
        else:
            return None
    return count


def enumerators(die):
    return [{'name': name_of(e), 'value': e.attributes['DW_AT_const_value'].value}
            for e in die.iter_children() if e.tag == 'DW_TAG_enumerator']


def channel_modes_by_enumerators(items):
    """Last resort for channel modes (D9): an enum whose enumerators all start with CM_."""
    names = [i['name'] for i in items if i['name'] != 'NUM_CHANNEL_MODES']
    return bool(names) and all(n.startswith('CM_') for n in names)


def build_facts(elf, field_names):
    ramp_size = None
    found = {}
    cm_fallback = None
    for cu in elf.get_dwarf_info().iter_CUs():
        for die in cu.iter_DIEs():
            if die.tag == 'DW_TAG_variable' and name_of(die) == 'pwm1_levels' and ramp_size is None:
                ramp_size = array_count(die)
            elif die.tag == 'DW_TAG_enumeration_type':
                items = enumerators(die)
                names = {i['name'] for i in items}
                for fact, (how, key, drop) in FACT_ENUMS.items():
                    hit = name_of(die) in key if how == 'tag' else key in names
                    if hit and fact not in found:
                        found[fact] = [i for i in items if i['name'] != drop]
                if cm_fallback is None and channel_modes_by_enumerators(items):
                    cm_fallback = [i for i in items if i['name'] != 'NUM_CHANNEL_MODES']
    if 'channelModes' not in found and cm_fallback:
        found['channelModes'] = cm_fallback
    if not ramp_size:
        raise NoLayout('ramp size not found (no array pwm1_levels in the debug info)')
    facts = {'rampSize': ramp_size}
    for fact in FACT_ENUMS:
        if found.get(fact):
            facts[fact] = found[fact]
    for field in field_names:
        for fact in FACTS_NEEDED.get(field, []):
            if fact not in facts:
                raise NoLayout(f'build fact {fact} not found, needed by field {field}')
    return facts


def symbol(elf, name):
    symtab = elf.get_section_by_name('.symtab')
    hits = symtab.get_symbol_by_name(name) if symtab else None
    return hits[0] if hits else None


def load_hex(path):
    mem, base = {}, 0
    with open(path) as f:
        for line in f:
            line = line.strip()
            if not line.startswith(':'):
                continue
            b = bytes.fromhex(line[1:])
            n, addr, kind = b[0], (b[1] << 8) | b[2], b[3]
            if kind == 0:
                for i in range(n):
                    mem[base + addr + i] = b[4 + i]
            elif kind == 2:
                base = ((b[4] << 8) | b[5]) << 4
            elif kind == 4:
                base = ((b[4] << 8) | b[5]) << 16
    return mem


def marker_from_source(src):
    with open(f'{src}/fsm/eeprom.h') as f:
        m = re.search(r'^\s*#define\s+EEP_MARKER\s+(\S+)', f.read(), re.M)
    if not m:
        raise NoLayout('EEP_MARKER not found in fsm/eeprom.h')
    return int(m.group(1).rstrip('uUlL'), 0)


def extract(elf_path, hex_path, src):
    with open(elf_path, 'rb') as f:
        elf = ELFFile(f)
        if symbol(elf, 'eeprom_wl') is not None:
            raise NoLayout('wear-levelling build (eeprom_wl present)')
        marker = marker_from_source(src)
        if marker != 0xA5:
            raise NoLayout(f'unexpected EEP_MARKER 0x{marker:02X}')

        struct = config_struct(elf)
        size = struct.attributes['DW_AT_byte_size'].value
        fields, expected = [], 0
        for m in struct.iter_children():
            if m.tag != 'DW_TAG_member':
                continue
            offset = m.attributes['DW_AT_data_member_location'].value
            ftype, count = member_type(m)
            width = 2 if ftype == 'u16' else 1
            if offset != expected:
                raise NoLayout(f'padding before {name_of(m)} (offset {offset}, expected {expected})')
            fields.append({'name': name_of(m), 'offset': offset, 'type': ftype, 'count': count})
            expected = offset + width * count
        if expected != size:
            raise NoLayout(f'struct size {size} != sum of fields {expected}')

        cfg = symbol(elf, 'cfg')
        if cfg is None or cfg['st_size'] != size:
            raise NoLayout('symbol cfg missing or of another size')
        data = elf.get_section_by_name('.data')
        if data is None or not (data['sh_addr'] <= cfg['st_value'] < data['sh_addr'] + data['sh_size']):
            raise NoLayout('cfg is not in .data (no initializer)')
        off = cfg['st_value'] - data['sh_addr']
        defaults = data.data()[off:off + size]

        # .data load address in flash: from the segment holding .data
        lma = None
        for seg in elf.iter_segments():
            if seg['p_type'] == 'PT_LOAD' and seg.section_in_segment(data):
                lma = data['sh_addr'] - seg['p_vaddr'] + seg['p_paddr']
        if lma is None:
            raise NoLayout('no load segment for .data')
        flash = load_hex(hex_path)
        at = lma + off
        if any(at + i not in flash for i in range(size)) or bytes(flash[at + i] for i in range(size)) != defaults:
            raise NoLayout(f'cfg defaults not found in the hex at 0x{lma + off:X}')

        facts = build_facts(elf, [f['name'] for f in fields])

    return {'eepStart': 0, 'marker': marker, 'size': size, 'fields': fields,
            'defaults': defaults.hex(), 'defaultsAt': lma + off, 'facts': facts}


def main():
    try:
        out = {'layout': extract(*sys.argv[1:4])}
    except NoLayout as e:
        out = {'noLayout': str(e)}
    print(json.dumps(out))


if __name__ == '__main__':
    main()
