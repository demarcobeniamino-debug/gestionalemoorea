// Tutte le date e le ore mostrate dalla cassa sono in ora italiana, qualunque sia il fuso del dispositivo
// (es. il telefono di Benny in Kazakistan). Va importato per primo, prima di qualsiasi formattazione.
import { FUSO } from '@gr/core';

type Opz = Intl.DateTimeFormatOptions | undefined;
const conFuso = (o: Opz): Intl.DateTimeFormatOptions => (o && o.timeZone ? o : { ...(o ?? {}), timeZone: FUSO });

const P = Date.prototype;
const ls = P.toLocaleString, lds = P.toLocaleDateString, lts = P.toLocaleTimeString;
P.toLocaleString = function (this: Date, l?: Intl.LocalesArgument, o?: Opz) { return ls.call(this, l, conFuso(o)); };
P.toLocaleDateString = function (this: Date, l?: Intl.LocalesArgument, o?: Opz) { return lds.call(this, l, conFuso(o)); };
P.toLocaleTimeString = function (this: Date, l?: Intl.LocalesArgument, o?: Opz) { return lts.call(this, l, conFuso(o)); };

const Originale = Intl.DateTimeFormat;
const ConFuso = function (this: unknown, l?: Intl.LocalesArgument, o?: Opz) { return new Originale(l, conFuso(o)); } as unknown as typeof Intl.DateTimeFormat;
Object.defineProperty(ConFuso, 'prototype', { value: Originale.prototype });
(ConFuso as { supportedLocalesOf: typeof Originale.supportedLocalesOf }).supportedLocalesOf = Originale.supportedLocalesOf;
(Intl as { DateTimeFormat: typeof Intl.DateTimeFormat }).DateTimeFormat = ConFuso;
