// Playing together on two devices: a straight connection between two open pages (WebRTC), made by scanning codes.
// Only points and notes go across, never a picture, and nothing passes through a server. That is why both devices have to be
// on the same Wi-Fi. The way of pairing comes from my own textarea-plus.
(function (root) {
  'use strict';

  const MOST_STRINGS = 40;
  const MOST_TEXT = 60000; // characters of one message
  const EVERY = 33; // ms between two messages
  const WAIT_MS = 25000;
  const SIGN_MS = 1000; // at least so often each side says that it is still there
  const GONE_MS = 8000;

  // --- Pairing codes -------------------------------------------------------------
  // A code is '1', 'o' or 'a' (offer or answer), and what cannot be guessed of a description: two keys, a fingerprint and
  // the addresses. The rest is always the same, so the code stays short and a webcam can read it.

  const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
  const IPV6 = /^(?=.*:)[\da-f:]{3,39}$/i;
  const LOCAL = /^[\da-f-]{36}\.local$/i;
  const KEY = /^[\w+/-]{4,64}$/;
  const HEX = /^[\dA-F]{64}$/;

  function pack({ type, sdp }) {
    const one = (what) => sdp.match(new RegExp(`^a=${what}:(\\S+)`, 'm'))?.[1] ?? '';
    const print = sdp.match(/^a=fingerprint:sha-256 (\S+)/mi)?.[1].replaceAll(':', '').toUpperCase() ?? '';
    const places = [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gmi)].map(([, address, port]) => `${address},${port}`);
    return ['1' + type[0], one('ice-ufrag'), one('ice-pwd'), print, ...new Set(places)].slice(0, 12).join('~');
  }

  // A code comes from outside, so every part has to look exactly as it should. Throws when one does not.
  function unpack(text) {
    const code = String(text).trim().split('#with=').at(-1);
    const [head, user, pass, print, ...places] = code.split('~');
    const good = places.map((p) => p.split(',')).filter(([address, port, more]) => more === undefined && /^\d{1,5}$/.test(port) && port > 0 && port < 65536 && [IPV4, IPV6, LOCAL].some((r) => r.test(address)));
    if (code.length > 1500 || !['1o', '1a'].includes(head) || !KEY.test(user) || !KEY.test(pass) || !HEX.test(print) || !good.length || good.length !== places.length || places.length > 8) throw new Error('That is not a code from Midair.');
    const offer = head === '1o';
    return {
      type: offer ? 'offer' : 'answer',
      sdp: ['v=0', 'o=- 1 1 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
        `a=ice-ufrag:${user}`, `a=ice-pwd:${pass}`, `a=fingerprint:sha-256 ${print.match(/../g).join(':')}`, `a=setup:${offer ? 'actpass' : 'active'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144',
        ...good.map(([address, port], i) => `a=candidate:${i + 1} 1 udp ${2113937151 - i} ${address} ${port} typ host`), 'a=end-of-candidates', ''].join('\r\n'),
    };
  }

  // --- Messages --------------------------------------------------------------------

  const number = (lo, hi) => (v) => Number.isFinite(v) && v >= lo && v <= hi;
  const share = number(-0.5, 1.5); // of the width or height
  const name = (v) => typeof v === 'string' && /^[\da-z-]{1,24}$/.test(v);
  const maybe = (test) => (v) => v === null || test(v);
  const [midi, unit, delay] = [number(12, 120), number(0, 1), number(0, 2)];
  // What every kind of message holds, piece by piece.
  const KINDS = {
    string: [name, share, share, share, share, midi, maybe(share), maybe(share)], // id, both ends, note, where it is pulled to
    note: [maybe(name), midi, unit, unit, delay, name], // string, note, force, along, seconds from now, sound
    bow: [name, unit, unit, name], // string, force, along, sound
    drum: [name, unit, delay],
    bass: [midi, unit, delay],
  };
  const fits = (kind) => (v) => Array.isArray(v) && v.length === KINDS[kind].length && KINDS[kind].every((test, i) => test(v[i]));
  const list = (v, most, test) => (Array.isArray(v) ? v.slice(0, most).filter(test) : []);

  // The other page may be another version, or not this page at all: only what fits comes in.
  function read(text) {
    if (typeof text !== 'string' || text.length > MOST_TEXT) return null;
    let m;
    try { m = JSON.parse(text); } catch { return null; }
    if (!m || typeof m !== 'object') return null;
    return {
      strings: list(m.strings, MOST_STRINGS, fits('string')),
      gone: list(m.gone, MOST_STRINGS, name),
      notes: list(m.notes, 64, fits('note')),
      bows: list(m.bows, 16, fits('bow')),
      still: list(m.still, 16, name),
      drums: list(m.drums, 32, fits('drum')),
      basses: list(m.basses, 16, fits('bass')),
      scale: ['hirajoshi', 'major', 'minor', 'suspended'].includes(m.scale) ? m.scale : null,
      hands: Array.isArray(m.hands) ? list(m.hands, 2, (h) => Array.isArray(h) && h.length === 47 && h.every(number(-4, 4))) : null,
    };
  }

  // --- The same strings on both sides --------------------------------------------------

  // `size()` is { width, height } of the picture that they hang in: both sides have their own.
  function createSync(air, { size, notes, noteAt, scale }) {
    const known = new Map(); // id → the row that the other side has
    const mine = Math.random().toString(36).slice(2, 8);
    let count = 0;
    const round = (v) => Math.round(v * 1e4) / 1e4;
    const row = (s) => {
      const { width, height } = size();
      const place = (p) => [round(p.x / width), round(p.y / height)];
      return [s.uid ??= `${mine}-${count++}`, ...place(s.a), ...place(s.b), s.note.midi, ...(s.bend ? place(s.bend) : [null, null])];
    };

    return {
      find: (id) => air.strings.find((s) => s.uid === id),
      // What changed here since the last time.
      changes() {
        const rows = air.strings.slice(0, MOST_STRINGS).map(row);
        const strings = rows.filter((r) => known.get(r[0]) !== JSON.stringify(r));
        const gone = [...known.keys()].filter((id) => !rows.some((r) => r[0] === id));
        for (const r of strings) known.set(r[0], JSON.stringify(r));
        for (const id of gone) known.delete(id);
        return strings.length || gone.length ? { strings, gone } : null;
      },
      apply({ strings, gone }) {
        const { width, height } = size();
        for (const id of gone) {
          known.delete(id);
          const s = this.find(id);
          if (s) air.remove(s);
        }
        for (const r of strings) {
          const [id, ax, ay, bx, by, midi_, x, y] = r;
          let s = this.find(id);
          if (s && air.holds(s)) continue; // your own hand goes first
          if (!s && air.strings.length >= MOST_STRINGS) continue;
          // Two screens differ in shape, so the length of a string cannot tell its note there. A step can.
          const step = Array.from({ length: notes }, (_, i) => i).find((i) => noteAt(i, scale()).midi === midi_);
          const ends = [{ x: ax * width, y: ay * height }, { x: bx * width, y: by * height }];
          if (!s) s = air.add(...ends, { uid: id, step });
          else air.change(s, ends, s.step === undefined ? undefined : step);
          s.bend = x === null || y === null ? null : { x: x * width, y: y * height };
          // If it is not the same here, because you decide about its note, the other side hears that next.
          known.set(id, JSON.stringify(r));
        }
      },
    };
  }

  // A hand as numbers: where it is as a share of the picture, and its shape in the page's own measure, so that it is not
  // squashed on a screen of another shape.
  const LONG = 1280;
  const packHand = ({ points, palm, gap, pinched, held }, { width, height }) => [points[9].x / width, points[9].y / height, palm / LONG, Math.min(4, gap), Number(pinched) + 2 * Number(held),
    ...points.flatMap((p) => [(p.x - points[9].x) / LONG, (p.y - points[9].y) / LONG])].map((v) => Math.max(-4, Math.min(4, Math.round(v * 1e4) / 1e4)));
  function unpackHand([x, y, palm, gap, state, ...rest], { width, height }) {
    const points = Array.from({ length: 21 }, (_, i) => ({ x: x * width + rest[i * 2] * LONG, y: y * height + rest[i * 2 + 1] * LONG }));
    return { theirs: true, points, palm: Math.max(1, palm * LONG), gap, pinched: Boolean(state & 1), held: Boolean(state & 2), lost: false, drift: null, point: { x: (points[4].x + points[8].x) / 2, y: (points[4].y + points[8].y) / 2 } };
  }

  // --- The connection --------------------------------------------------------------

  function createLink({ onOpen, onMessage, onEnd }) {
    if (typeof RTCPeerConnection !== 'function') throw new Error('This browser cannot connect to another device.');
    const pc = new RTCPeerConnection({ iceServers: [] });
    // Strings and notes must all arrive, in order. Hands only matter while they are new.
    const sure = pc.createDataChannel('strings', { negotiated: true, id: 0 });
    const quick = pc.createDataChannel('hands', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    let over = false;
    const end = () => { if (over) return; over = true; pc.close(); onEnd(); };
    sure.onopen = () => { if (!over) onOpen(); };
    sure.onclose = end;
    for (const channel of [sure, quick]) channel.onmessage = ({ data }) => { const m = read(data); if (m && !over) onMessage(m); };
    pc.onconnectionstatechange = () => { if (sure.readyState === 'open' && pc.connectionState === 'failed') end(); };
    const send = (channel) => (m) => { if (channel.readyState === 'open' && channel.bufferedAmount < 1e6) channel.send(JSON.stringify(m)); };
    // Some browsers never say that they have found all addresses.
    const gathered = () => new Promise((resolve) => {
      if (pc.iceGatheringState === 'complete') return resolve();
      setTimeout(resolve, 3000);
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') resolve(); };
    });
    const describe = async () => { await pc.setLocalDescription(); await gathered(); return pack(pc.localDescription); };
    return {
      offer: describe,
      async answer(offer) { await pc.setRemoteDescription(offer); return describe(); },
      accept: (answer) => pc.setRemoteDescription(answer),
      send: send(sure), sendHands: send(quick), end,
      get open() { return sure.readyState === 'open'; },
    };
  }

  // --- The page ----------------------------------------------------------------------

  // kit: { $, tell, script, FILES, video, air, size, notes, noteAt, scale, setScale, play: { note, bow, still, drum, bass }, start, onChange }
  function create(kit) {
    const { tell, video, air, size } = kit;
    const sync = createSync(air, kit);
    const element = (tag, more, ...inside) => { const e = Object.assign(document.createElement(tag), more); e.append(...inside); return e; };
    let link = null; // the one that is open, or being made
    let hands = [];
    let handsAt = 0;
    let out = {}; // notes that wait for the next message
    let timer = 0;
    let handsSent = 0;
    let [heardAt, saidAt] = [0, 0];
    let scaleSent = null;
    let looking = 0;
    let role = null;

    const picture = element('div', { className: 'code' });
    const says = element('p', { role: 'status' });
    const title = element('h2', { textContent: 'Play together' });
    const field = element('input', { type: 'text', placeholder: 'Or paste the code of the other device', ariaLabel: 'Code of the other device', autocomplete: 'off', oninput: () => { if (field.value.trim()) seen(field.value, true); } });
    const copy = element('button', { textContent: 'Copy', onclick: () => navigator.clipboard.writeText(copy.value).then(() => { copy.textContent = 'Copied'; }, () => tell('The browser did not allow copying.')) });
    const join = element('button', { textContent: 'Join', className: 'primary', hidden: true });
    const dialog = element('dialog', { id: 'together-panel', ariaLabel: 'Play together' }, element('header', {}, title, copy, element('button', { textContent: 'Close', onclick: () => dialog.close() })), says, join, picture, field);
    dialog.onclose = () => { clearInterval(looking); if (link && !link.open) { link.end(); link = null; } };
    document.body.append(dialog);
    addEventListener('pagehide', () => link?.end());

    async function draw(text) {
      const { default: qrcode } = await import(new URL(`${kit.FILES}vendor/qr/qrcode.mjs`, location.href));
      const code = qrcode(0, 'L');
      code.addData(text, 'Byte');
      code.make();
      const n = code.getModuleCount();
      let d = '';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
      picture.innerHTML = `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="Code for the other device" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path d="${d}"/></svg>`;
      copy.value = text;
      copy.textContent = 'Copy';
      copy.hidden = false;
    }

    // The camera that already looks at you also reads the code that you hold in front of it.
    async function look() {
      clearInterval(looking);
      let scan;
      if (globalThis.BarcodeDetector && (await BarcodeDetector.getSupportedFormats().catch(() => [])).includes('qr_code')) {
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        scan = async () => (await detector.detect(video))[0]?.rawValue;
      } else {
        await kit.script(`${kit.FILES}vendor/jsqr/jsQR.js`);
        const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        scan = async () => {
          const k = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
          const [w, h] = [Math.round(video.videoWidth * k), Math.round(video.videoHeight * k)];
          Object.assign(pen.canvas, { width: w, height: h });
          pen.drawImage(video, 0, 0, w, h);
          return jsQR(pen.getImageData(0, 0, w, h).data, w, h)?.data;
        };
      }
      let busy = false;
      clearInterval(looking);
      looking = setInterval(async () => {
        if (busy || !dialog.open || !video.videoWidth || video.paused) return;
        busy = true;
        try { const text = await scan(); if (text) await seen(text); } catch { /* one picture that cannot be read says nothing about the next */ }
        busy = false;
      }, 300);
    }

    const make = () => {
      link?.end();
      const mine = link = createLink({
        onOpen() {
          if (link !== mine) return;
          dialog.close();
          kit.start();
          scaleSent = role === 'host' ? null : kit.scale(); // the one who began chooses the scale
          heardAt = saidAt = performance.now();
          timer = setInterval(tick, EVERY);
          tell('You play together. You see the hands and strings of the other device.', true);
          kit.onChange(true);
        },
        onMessage: hear,
        onEnd() {
          if (link !== mine) return;
          const was = timer;
          clearInterval(timer);
          [link, hands, timer] = [null, [], 0];
          if (!was) return;
          tell('The other device is gone. The strings stay with you.');
          kit.onChange(false);
        },
      });
      return mine;
    };

    // A code in front of the camera, in the field or in the link of this page.
    let last = '';
    async function seen(text, typed = false) {
      if (text === last && !typed) return;
      let what;
      try { what = unpack(text); } catch (error) { if (typed) says.textContent = error.message; return; }
      last = text;
      field.value = '';
      if (what.type === 'offer') return ask(what);
      if (role !== 'host' || !link || link.open) return;
      const mine = link;
      says.textContent = 'Connecting…';
      try { await mine.accept(what); } catch { says.textContent = 'That code belongs to another try. Scan the new one on the other device.'; return; }
      setTimeout(() => { if (link === mine && !mine.open) says.textContent = 'The other device could not be reached. Both have to be on the same Wi-Fi, and a guest network does not work. Close this and try again.'; }, WAIT_MS);
    }

    // You have to say yes before anything of this device goes to another one.
    function ask(offer) {
      role = 'guest';
      title.textContent = 'Play together';
      says.textContent = 'Join the other device? It sees your hands as dots and hears what you play. It never gets your camera picture.';
      picture.replaceChildren();
      [copy.hidden, field.hidden, join.hidden] = [true, true, false];
      join.onclick = async () => {
        join.hidden = true;
        kit.start(); // while the press counts, or the sound may not start
        says.textContent = 'One moment…';
        try {
          await draw(await make().answer(offer));
          says.textContent = 'Now hold this code in front of the camera of the other device.';
        } catch (error) { console.error(error); says.textContent = 'That did not work. Start again on the other device.'; }
      };
      if (!dialog.open) dialog.showModal();
    }

    function tick() {
      const t = performance.now();
      if (t - heardAt > GONE_MS) return link.end(); // closed, asleep or out of reach: a connection takes much longer to notice
      const changed = sync.changes();
      const m = { ...out, ...changed };
      if (scaleSent !== kit.scale()) m.scale = scaleSent = kit.scale();
      out = {};
      if (Object.keys(m).length || t - saidAt > SIGN_MS) { link.send(m); saidAt = t; }
      const now = air.hands.filter((h) => !h.lost).slice(0, 2).map((h) => packHand(h, size()));
      if (now.length || handsSent) link.sendHands({ hands: now });
      handsSent = now.length;
    }

    function hear(m) {
      heardAt = performance.now();
      if (m.hands) { hands = m.hands.map((h) => unpackHand(h, size())); handsAt = performance.now(); return; }
      if (m.scale && m.scale !== kit.scale()) { scaleSent = m.scale; kit.setScale(m.scale); }
      sync.apply(m);
      for (const [id, ...rest] of m.notes) kit.play.note(sync.find(id), ...rest);
      for (const [id, ...rest] of m.bows) { const s = sync.find(id); if (s) kit.play.bow(s, ...rest); }
      for (const id of m.still) { const s = sync.find(id); if (s) kit.play.still(s); }
      for (const d of m.drums) kit.play.drum(...d);
      for (const b of m.basses) kit.play.bass(...b);
    }

    return {
      get on() { return Boolean(link?.open); },
      get hands() { return performance.now() - handsAt < 400 ? hands : []; },
      // kind: notes, bows, still, drums or basses. A string in it goes as its id.
      say(kind, first, ...rest) {
        if (!link?.open) return;
        (out[kind] ??= []).push(kind === 'still' ? first.uid : [first && typeof first === 'object' ? first.uid ?? null : first, ...rest.map((v) => (typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v))]);
      },
      async open() {
        role = 'host';
        last = '';
        title.textContent = 'Play together';
        [copy.hidden, field.hidden, join.hidden] = [true, false, true];
        picture.replaceChildren();
        says.textContent = 'One moment…';
        if (!dialog.open) dialog.showModal();
        try {
          const code = await make().offer();
          const page = location.protocol === 'file:' ? kit.FILES : location.href.split('#')[0];
          await draw(`${page}#with=${code}`);
          says.textContent = `Scan this with the camera of the other device and press Join there. It then shows a code too: ${video.videoWidth ? 'hold that in front of this camera' : 'turn on the camera here to read it, or paste it below'}. Both have to be on the same Wi-Fi.`;
          await look();
        } catch (error) { console.error(error); says.textContent = error.message; }
      },
      asked: (text) => seen(text, true),
      end() { link?.end(); },
    };
  }

  const api = { pack, unpack, read, createSync, packHand, unpackHand, create };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirTogether = api;
})(globalThis);
