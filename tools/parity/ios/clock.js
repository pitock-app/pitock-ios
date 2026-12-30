// Orologio finto: parte da una data fissa e poi scorre normalmente.
// Script semplice, senza import: lo usano il server, il browser e il bundle di prova.
(function () {
  var Real = globalThis.Date;
  if (Real.__finta) return;
  var base = Real.parse("2026-12-28T12:00:00+01:00");
  var start = Real.now();
  var now = function () {
    return base + (Real.now() - start);
  };
  function Finta(a, b, c, d, e, f, g) {
    if (!new.target) return new Finta().toString();
    var n = arguments.length;
    var value =
      n === 0 ? new Real(now()) : n === 1 ? new Real(a) : new Real(a, b, n > 2 ? c : 1, d || 0, e || 0, f || 0, g || 0);
    Object.setPrototypeOf(value, new.target.prototype);
    return value;
  }
  Finta.prototype = Real.prototype;
  Finta.now = now;
  Finta.parse = Real.parse;
  Finta.UTC = Real.UTC;
  Finta.__finta = true;
  globalThis.Date = Finta;
  // Riporta l'ora alla data fissa, più uno scarto in millisecondi.
  globalThis.__clockReset = function (offset) {
    start = Real.now() - (offset || 0);
  };
})();
