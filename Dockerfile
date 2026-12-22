FROM ghcr.io/g-core/fastedge-sdk-js-compiler:0.1.0@sha256:05c53ca5f0375bb72fc931388f96df7ea900c06fedbcce269680e5d8a991311c

WORKDIR /usr/src/app

COPY . .

ENTRYPOINT ["./runtime/fastedge/build.sh"]
