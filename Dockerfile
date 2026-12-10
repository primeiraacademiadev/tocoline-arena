FROM ghcr.io/primeiraacademiadev/virtual-api:0.2.1@sha256:119868e818fc1f75d3421235de64a0d0e36ae73c65f1505a33efc93d2cc6caca
COPY arena/ /arena/
ENV ARENA_DIR=/arena
LABEL org.opencontainers.image.source="https://github.com/primeiraacademiadev/tocoline-arena"
LABEL org.opencontainers.image.version="0.2.1"
USER node
