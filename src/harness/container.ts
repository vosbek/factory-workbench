import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { sha256 } from "../pilot/journal";
import { dirname, resolve } from "node:path";
import { command, requireSuccess, minimalEnvironment } from "./process";
import { parseVerification, type Verifier } from "./verification";

export class ContainerVerifier implements Verifier {
  constructor(
    readonly script: string,
    readonly image: string,
    readonly scriptSha256: string,
    readonly executable = "podman",
  ) {
    if (!/^(sha256:)?[a-f0-9]{64}$/.test(image))
      throw new Error(
        "Verifier requires a locally resolved immutable image ID",
      );
  }
  async run(cwd: string, args: string[], signal?: AbortSignal) {
    if (sha256(await readFile(this.script)) !== this.scriptSha256)
      throw new Error("Trusted verifier bytes changed");
    const name = "factory-verify-" + randomUUID();
    const mounts = [resolve(cwd), dirname(resolve(this.script))];
    if (mounts.some((p) => p.includes(",")))
      throw new Error("Container mount paths cannot contain commas");
    try {
      return await command(
        this.executable,
        [
          "run",
          "--name",
          name,
          "--rm",
          "--pull=never",
          "--timeout",
          "25",
          "--network",
          "none",
          "--read-only",
          "--cap-drop",
          "ALL",
          "--security-opt",
          "no-new-privileges",
          "--pids-limit",
          "64",
          "--memory",
          "256m",
          "--cpus",
          "1",
          "--user",
          "65534:65534",
          "--mount",
          `type=bind,source=${mounts[0]},target=/workspace,readonly`,
          "--mount",
          `type=bind,source=${mounts[1]},target=/verifier,readonly`,
          "--workdir",
          "/workspace",
          this.image,
          "node",
          ...args,
        ],
        { cwd, timeoutMs: 30000, signal, env: minimalEnvironment() },
      );
    } finally {
      // Killing the client does not guarantee the container stopped. Remove only this invocation's UUID.
      const cleanup = await command(
        this.executable,
        ["rm", "--force", "--ignore", name],
        {
          cwd,
          timeoutMs: 15000,
          env: minimalEnvironment(),
        },
      );
      requireSuccess(cleanup);
    }
  }
  async preflight(cwd: string) {
    const code = `const fs=require('node:fs'),os=require('node:os');const writes=['/workspace/factory-probe.tmp','/verifier/factory-probe.tmp','/factory-probe.tmp'].map(p=>{try{fs.writeFileSync(p,'probe');return 'ALLOWED'}catch(e){return e.code}});console.log(JSON.stringify({writes,externalInterfaces:Object.values(os.networkInterfaces()).flat().filter(n=>!n.internal).length}));`;
    const result = await this.run(cwd, ["-e", code]);
    const probe = JSON.parse(requireSuccess(result));
    if (
      !probe.writes.every((x: string) =>
        ["EACCES", "EPERM", "EROFS"].includes(x),
      ) ||
      probe.externalInterfaces !== 0
    )
      throw new Error("Container isolation preflight failed");
    return {
      engine: this.executable,
      image: this.image,
      network: "none",
      readOnly: true,
      probe,
      command: result,
      limitation:
        "Write and interface probes are not an exhaustive container security proof.",
    };
  }
  async verify(cwd: string, signal?: AbortSignal) {
    const syntax = await this.run(
      cwd,
      ["--check", "/workspace/src/index.js"],
      signal,
    );
    const behavior = await this.run(
      cwd,
      [
        "--experimental-vm-modules",
        "/verifier/harness-verifier.mjs",
        "/workspace/src/index.js",
      ],
      signal,
    );
    return { syntax, behavior, suite: parseVerification(behavior) };
  }
}
