FROM ghcr.io/primeiraacademiadev/virtual-api:0.2.0@sha256:b2d924aaabe34d7228a5e4de5b5a8b0a8ee7d6a2fb86c94e9fe447a887487822
COPY arena/ /arena/
ENV ARENA_DIR=/arena
LABEL org.opencontainers.image.source="https://github.com/primeiraacademiadev/tocoline-arena"
LABEL org.opencontainers.image.version="0.2.0"
USER node
