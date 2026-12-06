ARG ENGINE_IMAGE=ghcr.io/primeiraacademiadev/virtual-api:0.1.1@sha256:7c762b9711b37f8cb01f84e645b704d4d774cc4b4af87127fb22b30383e6ac75
FROM ${ENGINE_IMAGE}
COPY arena/ /arena/
ENV ARENA_DIR=/arena
LABEL org.opencontainers.image.source="https://github.com/primeiraacademiadev/tocoline-arena"
LABEL org.opencontainers.image.version="0.1.2"
USER node
