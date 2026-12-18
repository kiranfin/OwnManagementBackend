import {
  humanizeName,
  nameFromHealthBody,
  nameFromPath,
  parseEnvironName,
  parseSystemdUnit,
  pickServiceName,
  scriptPathFromCommand
} from "./service-name";

describe("humanizeName", () => {
  it("makes package names readable", () => {
    expect(humanizeName("tt-tracker")).toBe("TT Tracker");
    expect(humanizeName("@scope/own_management-backend")).toBe("OWN Management Backend");
    expect(humanizeName("dashboard")).toBe("Dashboard");
  });
});

describe("pickServiceName", () => {
  it("takes the first usable candidate in list order", () => {
    const picked = pickServiceName(
      [
        { source: "package", value: null },
        { source: "env", value: "" },
        { source: "systemd", value: "tt-tracker" },
        { source: "path", value: "other" }
      ],
      4001
    );

    expect(picked).toEqual({ name: "TT Tracker", nameSource: "systemd" });
  });

  it("keeps a Docker name as it is", () => {
    expect(pickServiceName([{ source: "docker", value: "my_Container-1" }], 3000)).toEqual({ name: "my_Container-1", nameSource: "docker" });
  });

  it("skips names that say nothing and falls back to the port", () => {
    const picked = pickServiceName(
      [
        { source: "package", value: "node" },
        { source: "health", value: "OK" }
      ],
      4001
    );

    expect(picked).toEqual({ name: "Dienst auf Port 4001", nameSource: "port" });
  });
});

describe("parseEnvironName", () => {
  it("reads npm_package_name and ignores every other key", () => {
    expect(parseEnvironName("PATH=/usr/bin\0SECRET=abc\0npm_package_name=tt-tracker\0HOME=/home/k\0")).toBe("tt-tracker");
  });

  it("falls back to the pm2 name", () => {
    expect(parseEnvironName("PM_ID=1\0name=billing\0")).toBe("billing");
  });

  it("returns null without either key", () => {
    expect(parseEnvironName("PATH=/usr/bin\0")).toBeNull();
  });
});

describe("parseSystemdUnit", () => {
  it("reads the service unit", () => {
    expect(parseSystemdUnit("0::/system.slice/tt-tracker.service\n")).toBe("tt-tracker");
  });

  it("takes the innermost service of a user session", () => {
    expect(parseSystemdUnit("0::/user.slice/user-1000.slice/user@1000.service/app.slice/tt-tracker.service\n")).toBe("tt-tracker");
  });

  it("skips generic units and scopes", () => {
    expect(parseSystemdUnit("0::/user.slice/user-1000.slice/session-3.scope\n")).toBeNull();
    expect(parseSystemdUnit("0::/user.slice/user-1000.slice/user@1000.service/init.scope\n")).toBeNull();
    expect(parseSystemdUnit("0::/system.slice/pm2-k.service\n")).toBeNull();
  });
});

describe("path names", () => {
  it("finds the script path in a command", () => {
    expect(scriptPathFromCommand("node /home/k/tt-tracker/dist/main.js --port 4001")).toBe("/home/k/tt-tracker/dist/main.js");
    expect(scriptPathFromCommand("node")).toBeNull();
  });

  it("uses the last folder that is not generic", () => {
    expect(nameFromPath("/home/k/tt-tracker/dist/main.js")).toBe("tt-tracker");
    expect(nameFromPath("/srv/billing/current")).toBe("billing");
    expect(nameFromPath("/opt/shop/releases/20261201")).toBe("shop");
  });

  it("returns null when nothing is left", () => {
    expect(nameFromPath("/")).toBeNull();
    expect(nameFromPath("/home/k")).toBeNull();
    expect(nameFromPath("relative/path")).toBeNull();
  });
});

describe("nameFromHealthBody", () => {
  it("reads short name fields of a JSON answer", () => {
    expect(nameFromHealthBody('{"status":"ok","service":"tt-tracker"}')).toBe("tt-tracker");
    expect(nameFromHealthBody('{"name":"' + "x".repeat(80) + '"}')).toBeNull();
    expect(nameFromHealthBody('{"status":"ok"}')).toBeNull();
  });

  it("reads the title of an HTML page", () => {
    expect(nameFromHealthBody("<html><head><title> Grafana </title></head>")).toBe("Grafana");
  });

  it("ignores broken JSON and plain text", () => {
    expect(nameFromHealthBody('{"name": "tt')).toBeNull();
    expect(nameFromHealthBody("OK")).toBeNull();
  });
});
