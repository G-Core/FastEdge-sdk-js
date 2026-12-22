## Compiler Environment

This is the build environment for creating the lib folder contents in CI/CD.

It is essentially all the build tools required for creating the FastEdge runtime wasm.

Tools include things like:

Clang18 / Cmake / Rust / wasm32-wasi toolchain etc..

### Publishing the Compiler image

The image is published to `ghcr.io/g-core/fastedge-sdk-js-compiler` by the
**Build and Publish Compiler Image** workflow: run it by hand from `main` with a new version
whenever `compiler/Dockerfile` changes. The run summary prints the digest; pin it in the root
`Dockerfile` as `ghcr.io/g-core/fastedge-sdk-js-compiler:<version>@<digest>`.
A new package starts private on GHCR: after its first publish, set its visibility to public so
CI and contributors can pull it without credentials.

To build it locally (from the rootdir):

```sh
docker build -t fastedge-sdk-js-compiler -f ./compiler/Dockerfile .
```

## How to use it locally:

### Creating a Build Image (from the rootdir):

This uses the compiler image from above `harbor.p.gc.onl/fastedge/clang-monkey-compiler:0.0.3`

and loads the codebase ready for compiling.

```sh
docker build -t clang-monkey .
```

Then run it to compile the binary files:

- release build

```sh
docker run -v $(pwd)/lib:/usr/src/app/lib clang-monkey
```

- dev build

```sh
docker run -v $(pwd)/lib:/usr/src/app/lib clang-monkey --debug
```
