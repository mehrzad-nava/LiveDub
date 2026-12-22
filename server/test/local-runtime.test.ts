import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocalRuntime } from "../src/providers/local";
const mock = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("node:child_process", () => ({
  spawn: mock.spawn,
  default: { spawn: mock.spawn },
}));
let requests: { id: number; action: string }[] = [];
let child: EventEmitter & {
  stdout: PassThrough;
  stderr: PassThrough;
  stdin: Writable;
  kill: ReturnType<typeof vi.fn>;
};
let local: LocalRuntime;
beforeEach(() => {
  vi.useFakeTimers();
  requests = [];
  child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new Writable({
      write(chunk, _encoding, done) {
        requests.push(JSON.parse(chunk.toString()));
        done();
      },
    }),
    kill: vi.fn(),
  });
  mock.spawn.mockReturnValue(child);
  local = new LocalRuntime({
    python: "/nonexistent/python",
    whisper: "/nonexistent/model",
    argos: "/nonexistent/argos",
    device: "cpu",
  });
});
afterEach(() => {
  local.stop();
  vi.useRealTimers();
});
it("correlates partial JSON lines and never accepts a stale request ID", async () => {
  const request = local.request("info", {}, new AbortController().signal);
  child.stdout.write('{"id":999,"data":"stale"}\n');
  child.stdout.write(`{"id":${requests[0].id},"data":{"runtime":`);
  child.stdout.write("true}}\n");
  await expect(request).resolves.toEqual({ runtime: true });
  expect(mock.spawn.mock.calls.at(-1)?.[1]).toContainEqual(
    expect.stringContaining("local_worker.py"),
  );
});
it("aborts worker inference, kills the child and rejects all pending work", async () => {
  const controller = new AbortController();
  const one = local.request("transcribe", { pcm: "AA==" }, controller.signal);
  const two = local.request("translate", {}, new AbortController().signal);
  const rejected = Promise.all([
    expect(one).rejects.toMatchObject({ code: "ABORTED" }),
    expect(two).rejects.toMatchObject({ code: "ABORTED" }),
  ]);
  controller.abort();
  await rejected;
  expect(child.kill).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it("bounds outstanding requests and times out instead of accumulating work", async () => {
  const first = local.request("one", {}, new AbortController().signal);
  const second = local.request("two", {}, new AbortController().signal);
  await expect(
    local.request("three", {}, new AbortController().signal),
  ).rejects.toMatchObject({ code: "BACKLOG" });
  const rejected = Promise.all([
    expect(first).rejects.toMatchObject({ code: "TIMEOUT" }),
    expect(second).rejects.toMatchObject({ code: "TIMEOUT" }),
  ]);
  await vi.advanceTimersByTimeAsync(120000);
  await rejected;
  expect(child.kill).toHaveBeenCalledOnce();
});
it("redacts worker failures into bounded error codes and ignores stderr", async () => {
  const promise = local.request("translate", {}, new AbortController().signal);
  child.stderr.write("PRIVATE TRANSCRIPT and secrets");
  child.stdout.write(
    JSON.stringify({ id: requests[0].id, error: "LANGUAGE" }) + "\n",
  );
  await expect(promise).rejects.toMatchObject({
    code: "MODEL",
    message: "MODEL",
  });
});
