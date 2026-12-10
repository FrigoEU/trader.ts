import currency from "currency.js";
import httpMocks from "node-mocks-http";
import assert from "node:assert";
import { test } from "node:test";
import { Left, Right } from "purify-ts";
import { builtinEncoders, makeRoute } from "../route";
import { Router, ServerRequest, ServerResponse, apiSpec } from "../router";

test("Router tests", async function () {
  const router = new Router();

  // registerBogusRoutes(router);

  router.custom(
    apiSpec({
      route: makeRoute("/abc/def/{identifier:number}/ghi"),
      method: "GET",
      body: null,
      returns: builtinEncoders.null,
    }),
    async () => Right({}),
    async function (_ctx, { identifier }, _b, _auth, _req, res) {
      res.write(identifier.toString());
      return undefined;
    }
  );

  router.custom(
    apiSpec({
      route: makeRoute("/123/{text:string}"),
      method: "GET",
      body: null,
      returns: builtinEncoders.null,
    }),
    async () => Right({}),
    async function (_ctx, { text }, _b, _auth, _req, res) {
      res.write(text);
      return undefined;
    }
  );

  router.custom(
    apiSpec({
      route: makeRoute(
        "/withparams/{text:string}?{param1:string}&{param2:number}"
      ),
      method: "GET",
      body: null,
      returns: builtinEncoders.null,
    }),
    async () => Right({}),
    async function (_ctx, { text, param1, param2 }, _ps, _auth, _req, res) {
      res.write(text + (param1 || "") + (param2 || ""));
      return undefined;
    }
  );

  const currRoute = makeRoute("/currency/{curr:currency}/ghi");
  router.custom(
    apiSpec({
      route: currRoute,
      method: "GET",
      body: null,
      returns: builtinEncoders.null,
    }),
    async () => Right({}),
    async function (_ctx, { curr }, _b, _auth, _req, res) {
      res.write(curr.toString());
      console.log(typeof curr.value);
      return undefined;
    }
  );

  const start = performance.now();

  const spy1 = makeSpy1();
  router.run(
    { redirectOnUnauthorizedPage: null },
    {},
    {
      url: "/haha",
      method: "GET",
    } as ServerRequest,
    ({ write: spy1 } as unknown) as ServerResponse
  );

  testEq(spy1.called, false);

  const spy2 = makeSpy1();
  router.run(
    { redirectOnUnauthorizedPage: null },
    {},
    httpMocks.createRequest({
      url: "/abc/def/666/ghi",
      method: "GET",
    }) as ServerRequest,
    ({ write: spy2 } as unknown) as ServerResponse
  );

  await sleep(0);

  testEq(spy2.called, true);
  testEq(spy2.lastArg, 666);

  const spy3 = makeSpy1();
  router.run(
    { redirectOnUnauthorizedPage: null },
    {},
    httpMocks.createRequest({
      url: "/123/mytext",
      method: "GET",
    }) as ServerRequest,
    ({ write: spy3 } as unknown) as ServerResponse
  );

  await sleep(0);

  testEq(spy3.called, true);
  testEq(spy3.lastArg, "mytext");

  const sp4 = makeSpy1();
  router.run(
    { redirectOnUnauthorizedPage: null },
    {},
    httpMocks.createRequest({
      url: "/withparams/mytext?param2=123",
      method: "GET",
    }) as ServerRequest,
    ({ write: sp4 } as unknown) as ServerResponse
  );

  await sleep(0);

  testEq(sp4.called, true);
  testEq(sp4.lastArg, "mytext123");

  const sp5 = makeSpy1();
  router.run(
    { redirectOnUnauthorizedPage: null },
    {},
    httpMocks.createRequest({
      url: currRoute.link({ curr: currency(12.25) }),
      method: "GET",
    }) as ServerRequest,
    ({ write: sp5 } as unknown) as ServerResponse
  );

  await sleep(0);

  testEq(sp5.called, true);
  testEq(sp5.lastArg, "12.25");

  const sp6 = makeSpy1();
  router.run(
    { redirectOnUnauthorizedPage: null },
    {},
    httpMocks.createRequest({
      url: "/currency/12.25/ghi",
      method: "GET",
    }) as ServerRequest,
    ({ write: sp6 } as unknown) as ServerResponse
  );

  await sleep(0);

  testEq(sp6.called, true);
  testEq(sp6.lastArg, "12.25");

  const sp7 = makeSpy1();
  router.run(
    { redirectOnUnauthorizedPage: null },
    {},
    httpMocks.createRequest({
      url: "/currency/haha/ghi",
      method: "GET",
    }) as ServerRequest,
    ({ write: sp7 } as unknown) as ServerResponse
  );

  await sleep(0);

  testEq(sp7.called, false);

  const end = performance.now();
  console.log("--- " + (end - start).toString() + "ms");
});

test("Route with fragment link", async function () {
  const router = new Router();

  router.custom(
    apiSpec({
      route: makeRoute("/abc#{id:string}"),
      method: "GET",
      body: null,
      returns: builtinEncoders.null,
    }),
    async () => Right({}),
    async function (_ctx, { id }, _b, _auth, _req, res) {
      res.write(id.toString());
      return undefined;
    }
  );

  const sp = makeSpy1();
  router.run(
    { redirectOnUnauthorizedPage: null },
    {},
    httpMocks.createRequest({
      url: "/abc#myname",
      method: "GET",
    }) as ServerRequest,
    ({ write: sp } as unknown) as ServerResponse
  );

  await sleep(0);

  testEq(sp.called, true);
  testEq(sp.lastArg, "myname");
});

test("Authorization gets the decoded body", async function () {
  const router = new Router();

  const bodyEncoder = {
    parse: (s: string) => Right(JSON.parse(s) as { id: number }),
    serialize: (b: { id: number }) => JSON.stringify(b),
  };

  router.api(
    apiSpec({
      route: makeRoute("/withbody"),
      method: "POST",
      body: bodyEncoder,
      returns: builtinEncoders.string,
    }),
    async (_req, _ctx, _p, body) =>
      body.id === 1 ? Right({}) : Left("Not your id"),
    async (_ctx, _p, b) => "ok " + b.id.toString(),
    { dontCompress: true },
  );

  async function post(id: number) {
    const req = httpMocks.createRequest({ url: "/withbody", method: "POST" });
    const res = httpMocks.createResponse();
    router.run(
      { redirectOnUnauthorizedPage: null },
      {},
      req as ServerRequest,
      res as unknown as ServerResponse,
    );
    req.emit("data", JSON.stringify({ id }));
    req.emit("end");
    await sleep(0);
    return { status: res.statusCode, data: res._getData() as string };
  }

  const allowed = await post(1);
  testEq(allowed.status, 200);
  testEq(allowed.data.includes("ok 1"), true);

  testEq((await post(2)).status, 401);
});

function makeSpy1() {
  const spy = (p: any) => {
    spy.lastArg = p as any;
    spy.called = true;
  };
  spy.called = false;
  spy.lastArg = "" as any;
  return spy;
}

function testEq<T>(t1: T, t2: T) {
  return assert.deepEqual(t1, t2);
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
function registerBogusRoutes(router: Router<{}>) {
  let i = 0;
  while (i++ < 500) {
    router.custom(
      apiSpec({
        route: makeRoute(
          `/${generateRandomWord()}/${generateRandomWord()}/ghi`
        ),
        method: "GET",
        body: null,
        returns: builtinEncoders.null,
      }),
      async () => Right({}),
      async function (_ctx, _p, _b, _auth, _req, res) {
        return undefined;
      }
    );
  }
}

function generateRandomWord(): string {
  const letters: string = "abcdefghijklmnopqrstuvwxyz";
  let word: string = "";

  for (let i = 0; i < 10; i++) {
    const randomIndex: number = Math.floor(Math.random() * letters.length);
    word += letters[randomIndex];
  }

  return word;
}
