# Toolchain for building Anduril releases reproducibly (add-eeprom-editor, design D1).
# Matches upstream CI (ToyKeeper/anduril .github/workflows/compile.yml: ubuntu-26.04 + apt gcc-avr).
FROM ubuntu:26.04
RUN apt-get -qqy update \
 && DEBIAN_FRONTEND=noninteractive apt-get -qqy install --no-install-recommends \
      avr-libc binutils-avr gcc-avr git unzip wget ca-certificates python3 python3-pyelftools \
 && rm -rf /var/lib/apt/lists/*
COPY build-in-container.sh extract.py /layout/
ENTRYPOINT ["bash", "/layout/build-in-container.sh"]
