import { describe, expect, it } from "vitest";
import { fieldDateText, formatFieldDate, parseFieldDate } from "../src/ui/date";

// Fuso con ora legale: il 29/03/2026 le 02:30 non esistono.
process.env.TZ = "Europe/Rome";

const now = new Date(2030, 0, 2, 3, 4);

describe("campo data", () => {
  it("andata e ritorno senza spostamenti di fuso", () => {
    for (const day of ["2026-01-01", "2026-03-29", "2026-10-25", "2026-12-31"]) {
      expect(formatFieldDate(parseFieldDate(day, now), "date")).toBe(day);
    }
    expect(formatFieldDate(parseFieldDate("2026-12-31T23:59", now), "datetime")).toBe("2026-12-31T23:59");
    expect(formatFieldDate(parseFieldDate("", now), "datetime")).toBe("2030-01-02T03:04");
  });

  it("testo del campo come Safari it-IT", () => {
    expect(fieldDateText("2026-12-01")).toBe("1 dic 2026");
    expect(fieldDateText("2026-12-10T16:01")).toBe("10 dic 2026, 16:01");
    expect(fieldDateText("")).toBe("");
  });
});
