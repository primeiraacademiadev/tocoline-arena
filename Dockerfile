FROM ghcr.io/primeiraacademiadev/virtual-api:0.1.0@sha256:90e59b9cd26ffa949cfc97b718f2cd03afe00a4c596f0acb4703dda3eccf7945
COPY arena/ /arena/
ENV ARENA_DIR=/arena
LABEL org.opencontainers.image.source="https://github.com/primeiraacademiadev/tocoline-arena"
LABEL org.opencontainers.image.version="0.1.0"
