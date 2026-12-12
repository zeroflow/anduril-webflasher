# embeddable-widget Specification

## Purpose

Lets other web pages read an Anduril light and write its settings through one embeddable
component, with the same safety rules as this page's own settings write.

## Requirements

### Requirement: Loading the component
The system SHALL publish the component as one ES module at a versioned path of the site. A host page SHALL need only a module script tag and the `<anduril-light>` element. By default the component SHALL load catalog data from the site it was loaded from; a `catalog` attribute SHALL override that base URL.

#### Scenario: Minimal integration
- **WHEN** a page on another origin includes the module from `widget/v1/` and an `<anduril-light>` element
- **THEN** the element shows the panel display with "no device" and a connect key, without further setup by the host

#### Scenario: Catalog from a mirror
- **WHEN** the element has a `catalog` attribute naming another base URL
- **THEN** releases, manifests, hex files and layouts are fetched from that base URL

#### Scenario: Browser without Web Serial or WebUSB
- **WHEN** the browser offers neither Web Serial nor WebUSB
- **THEN** the element says which browsers are needed, and `read()` and `write()` reject with `unsupported-browser`

### Requirement: Versioned contract
Within one version path the component SHALL change only additively: new optional parameters, result fields, events and error codes. The catalog paths and layout format it reads SHALL be kept compatible for as long as that version is published. A breaking change SHALL get a new version path, and earlier paths SHALL stay published.

#### Scenario: Host on v1 after a later release
- **WHEN** a v2 of the component is published
- **THEN** a host loading `widget/v1/` keeps working with the same API and results

### Requirement: Connecting a light
The component SHALL connect over a serial UPDI adapter or a USBasp, using an adapter already granted as this page does, and SHALL open the browser's device chooser only on a user gesture. `read()` and `write()` SHALL accept an optional adapter (`updi` or `usbasp`). A call with a gesture SHALL open the chooser of the given adapter, or of the only one the browser supports; when the browser supports both and none is given, the component SHALL show its connect keys. A call without a gesture SHALL wait for the user to press the component's connect key.

#### Scenario: Call from the host's click handler
- **WHEN** the host calls `read({ adapter: 'usbasp' })` inside its own button's click handler and no adapter is granted yet
- **THEN** the browser's USB device chooser opens without a second click

#### Scenario: Both adapters possible, none named
- **WHEN** the browser has Web Serial and WebUSB, no adapter is granted, and the host calls `read()` inside its click handler without an adapter
- **THEN** the component shows its connect keys and the call completes after the user presses one

#### Scenario: Call without a gesture
- **WHEN** the host calls `read()` outside a user gesture and no adapter is granted yet
- **THEN** the component shows the connect key and the call completes after the user presses it

#### Scenario: Chooser closed
- **WHEN** the user closes the device chooser without choosing
- **THEN** the call rejects with `no-adapter`

#### Scenario: No light on the adapter
- **WHEN** the adapter opens but no light answers
- **THEN** the call rejects with `no-light` and the component shows the same advice as this page

### Requirement: One operation at a time
The component SHALL run one operation at a time. A call made while another runs SHALL reject with `busy` and SHALL NOT affect the running one.

#### Scenario: Second call
- **WHEN** the host calls `write()` while a `read()` is still reading
- **THEN** the `write()` rejects with `busy` and the `read()` completes normally

### Requirement: Reading a light
`read()` SHALL identify the MCU, read the full backup as this page does, identify the build and resolve with model number, build date, MCU, model name, serial number (null without one), the EEPROM bytes, the build's settings layout (null for an unknown build), the backup, and the reason the catalog could not be read (null when it was read).

#### Scenario: Read of a matched light
- **WHEN** a light running a catalog build with a layout is connected and the host calls `read()`
- **THEN** the call resolves with its model number, build date, MCU, name, serial, the full EEPROM, the layout and the backup

#### Scenario: Read of an unknown build
- **WHEN** the light's flash equals no catalog hex
- **THEN** the call resolves with the EEPROM, the backup, the model number and build from the version string if found, and a null layout

#### Scenario: Read of an ISP light
- **WHEN** an attiny1634 is connected through a USBasp and the host calls `read()`
- **THEN** the call resolves with a null serial and otherwise the same fields

#### Scenario: Locked light
- **WHEN** the connected light is locked
- **THEN** the call rejects with `locked` and nothing is erased

#### Scenario: Connection lost while reading
- **WHEN** the connection drops during the read
- **THEN** the call rejects with `connection` and no partial backup is handed to the host

### Requirement: Host requirements narrow the accepted lights
`read()` and `write()` SHALL accept optional required values for model number, MCU, build and serial number. When a given value differs from the light's, the call SHALL reject with `mismatch` naming the field, the expected and the found value. Required values SHALL NOT relax any other check.

#### Scenario: Wrong model on read
- **WHEN** the host calls `read()` requiring model `0461` and the light is a `0281`
- **THEN** the call rejects with `mismatch` naming the model, and the EEPROM is not handed to the host

#### Scenario: Required build on write
- **WHEN** the host calls `write()` requiring build `2026-10-26` and the light runs `2026-09-12`, even with an identical layout
- **THEN** the call rejects with `mismatch` naming the build, and nothing is written

### Requirement: Backup before a write
`write()` SHALL write only after a full backup of the connected light has been read in the current session and handed to the host. A backup from an earlier `read()` SHALL be reused only while the same connection is open and MCU, signature and serial number are unchanged.

#### Scenario: Write after read
- **WHEN** the host calls `read()` and then `write()` without the light being disconnected
- **THEN** no second backup is read

#### Scenario: Write without read
- **WHEN** the host calls `write()` with no backup in the session
- **THEN** the component reads and hands over a backup before it checks the image

#### Scenario: Another light connected
- **WHEN** the light was disconnected after `read()` and a light is connected for `write()`
- **THEN** a new backup is read before anything is written

### Requirement: The light is checked again before writing
After the user confirms a write and before any byte is written, the component SHALL read the light's EEPROM again and compare it with the EEPROM the write was planned from. When they differ, it SHALL write nothing, drop the session backup and reject with `light-changed`.

#### Scenario: Another ISP light on the clip
- **WHEN** the host called `read()` on an attiny85 through a USBasp, the clip is moved to another attiny85 with other settings, and the host calls `write()`
- **THEN** after the user presses "write" the call rejects with `light-changed`, nothing is written, and the next call reads a new backup

#### Scenario: Light unchanged
- **WHEN** the EEPROM read again equals the one the write was planned from
- **THEN** the write proceeds

### Requirement: Catalog not reachable
When the catalog cannot be read, `write()` SHALL reject with `catalog`, and `read()` SHALL resolve with the backup, a null layout and the reason.

#### Scenario: Catalog offline on read
- **WHEN** the catalog base answers with an error while a light is read
- **THEN** `read()` resolves with the EEPROM, the backup, a null layout and a non-null `catalogError`

#### Scenario: Catalog offline on write
- **WHEN** the catalog cannot be read during `write()`
- **THEN** the call rejects with `catalog` and nothing is written

### Requirement: The backup is handed to the host
The component SHALL dispatch a `backup` event when a backup completes, before any write, carrying the backup, its ZIP file name and a way to get the ZIP bytes. The component SHALL itself store nothing in the browser and send nothing to any server.

#### Scenario: Host listens
- **WHEN** a backup completes
- **THEN** a `backup` event is dispatched whose ZIP has the same contents as a ZIP saved by this page

#### Scenario: Nothing stored
- **WHEN** a session of `read()` and `write()` ends
- **THEN** the component has written nothing to IndexedDB, localStorage or any other browser storage, and has made no request except catalog fetches

### Requirement: Host keeping a backup
When the host provides a keep hook, the component SHALL call it with each new backup and wait for it before asking the user to confirm a write. A result SHALL show as the keep lamp's word; a failure SHALL show as a fault with its message. Neither SHALL block the write.

#### Scenario: Hook succeeds
- **WHEN** the host's keep hook resolves with "kept on server"
- **THEN** the keep lamp shows "kept on server" before the confirmation appears

#### Scenario: Hook fails
- **WHEN** the host's keep hook throws
- **THEN** the keep lamp shows a fault with the message, and the user can still confirm the write

### Requirement: Saving the backup in the component
The component SHALL always offer a "save ZIP" key for the session backup and SHALL show whether it was saved in this session.

#### Scenario: Host keeps nothing
- **WHEN** the host has no keep hook and no `backup` listener
- **THEN** the user can save the backup as a ZIP from the component, and the ZIP lamp shows "ZIP not saved" until they do

### Requirement: The image names its build
`write()` SHALL require the model number and build date the image was made for. A call without them SHALL reject with `invalid-image` before connecting.

#### Scenario: No build given
- **WHEN** the host calls `write()` with an image and no model and build
- **THEN** the call rejects with `invalid-image` and no device chooser opens

#### Scenario: Build not in the catalog
- **WHEN** the named model and build have no catalog entry with a layout
- **THEN** the call rejects with `unknown-build` naming them

### Requirement: Image and light must agree in meaning
`write()` SHALL write only when the light's build is a catalog build with a layout and that layout and its build facts equal those of the build the image was made for: EEPROM start, settings size, every field's name, offset, size and type, ramp size, channel modes, strobe modes and aux patterns and colours. Defaults SHALL NOT be compared.

#### Scenario: Same layout, other release
- **WHEN** the image was made for 0461 r2026-09-12 and the light runs 0461 r2026-10-26 with an equal layout and equal facts
- **THEN** the write proceeds to the confirmation

#### Scenario: Different layout
- **WHEN** the light's layout differs from the image's build layout
- **THEN** the call rejects with `mismatch` stating the first differing field, and nothing is written

#### Scenario: Same layout, different channel modes
- **WHEN** the layouts are equal but the light's build has other channel modes
- **THEN** the call rejects with `mismatch` naming the channel modes

#### Scenario: Layout without build facts
- **WHEN** the image's build layout or the light's has no build facts
- **THEN** the call rejects with `mismatch`, and nothing is written

#### Scenario: Unknown build on the light
- **WHEN** the light's flash equals no catalog hex with a layout
- **THEN** the call rejects with `unknown-build`, and the backup has still been handed to the host

### Requirement: Image format and content
`write()` SHALL accept the image as Intel HEX text or bytes starting at EEPROM address 0, covering at least the settings block. The marker byte SHALL be present and every value SHALL lie in its field's range. Otherwise the call SHALL reject with `invalid-image` listing the problems, before the user is asked to confirm.

#### Scenario: Image from an EEPROM editor
- **WHEN** the image is an Intel HEX file of the whole EEPROM with the marker and valid values
- **THEN** it is accepted

#### Scenario: Missing marker
- **WHEN** the image has no `0xA5` at the build's EEPROM start
- **THEN** the call rejects with `invalid-image` stating the missing marker

#### Scenario: Value out of range
- **WHEN** a field in the image holds a value outside its range
- **THEN** the call rejects with `invalid-image` naming the field and the value

#### Scenario: Bytes beyond the settings block
- **WHEN** the image has bytes after the settings block that differ from the light's EEPROM
- **THEN** those bytes are not written

### Requirement: The user confirms every write in the component
Before writing, the component SHALL list every changed setting with its label and old and new value by meaning and SHALL write only after the user presses its "write" key. A press generated by a script SHALL NOT start the write. "Cancel" SHALL reject the call with `cancelled`.

#### Scenario: Confirmed write
- **WHEN** the image changes the ramp ceiling and the user presses "write"
- **THEN** the component lists "ramp ceiling 150 → 120" before the press and writes after it

#### Scenario: Script presses the key
- **WHEN** a script dispatches a click on the component's "write" key
- **THEN** nothing is written

#### Scenario: Cancelled
- **WHEN** the user presses "cancel" in the confirmation
- **THEN** the call rejects with `cancelled` and nothing is written

#### Scenario: Nothing changes
- **WHEN** the image equals the light's settings
- **THEN** the call resolves with no changes, without asking and without writing

### Requirement: Writing and verifying settings
The component SHALL write only the bytes of changed fields, or the whole settings block with the marker when the light never saved settings, then read the EEPROM back and compare the whole settings block. It SHALL resolve with the changes and the read-back, or reject with `verify` naming the first differing field.

#### Scenario: Successful write
- **WHEN** a confirmed write completes and the read-back matches
- **THEN** the call resolves with the changes and the read-back EEPROM, and the component shows the settings written and verified

#### Scenario: Never-saved light
- **WHEN** the light's EEPROM has no marker
- **THEN** the whole settings block with the marker is written and verified

#### Scenario: Read-back differs
- **WHEN** the read-back differs from the intended settings
- **THEN** the call rejects with `verify` naming the first differing field, and the component points to the backup taken before the write

#### Scenario: Connection lost while writing
- **WHEN** the connection drops during the write
- **THEN** the call rejects with `connection`, and the component tells the user to reconnect and that the backup holds the previous settings

### Requirement: What the component shows
The component SHALL show the panel display as this page does (model, MCU, signature, serial, flash size, build), a status line with lamps for the adapter, the host's keeping of the backup and the ZIP, the keys "save ZIP" and "start over", and the current step, progress, confirmation and result.

#### Scenario: After a verified write
- **WHEN** a write has been verified
- **THEN** the component shows the light's model and build on the display, "settings written and verified" with the number of changes, and the "save ZIP" and "start over" keys

#### Scenario: Start over
- **WHEN** the user presses "start over"
- **THEN** the component disconnects, discards the session backup and shows "no device"

### Requirement: Progress and errors reach the host
The component SHALL dispatch a `state` event on each change of step with the step and progress counts. Every rejection SHALL carry one of the codes `cancelled`, `busy`, `unsupported-browser`, `no-adapter`, `no-light`, `locked`, `unknown-build`, `mismatch`, `invalid-image`, `connection`, `verify`, `light-changed`, `catalog`, and the message the component shows.

#### Scenario: Host shows progress
- **WHEN** a backup is being read
- **THEN** `state` events report the reading step with done and total bytes

#### Scenario: Error message
- **WHEN** a call rejects
- **THEN** the error's code is one of the listed codes and its message equals the text shown in the component

### Requirement: Removing the component
When the element is removed from the page, the component SHALL close the connection and drop the session backup. A call waiting for the connect key SHALL reject with `no-adapter`, a call waiting for confirmation with `cancelled`. Moving the element within the page SHALL keep the session.

#### Scenario: Removed after a read
- **WHEN** the host removes the element after `read()` and adds a new `<anduril-light>`
- **THEN** the new element can open the same adapter

#### Scenario: Moved within the page
- **WHEN** the host moves the element to another place in the page
- **THEN** the connection and the session backup are kept

### Requirement: Example integration
The site SHALL publish an example page that uses the component as a host would, with a read button that shows the result and a write that takes an EEPROM file and the build it was made for.

#### Scenario: Example works from the published site
- **WHEN** the example page is opened from the published site with a UPDI light connected
- **THEN** reading shows the light's model, build and settings layout, and writing an edited EEPROM file goes through the confirmation and verifies
