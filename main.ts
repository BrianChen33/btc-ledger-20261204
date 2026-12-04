// BTC Ledger bot: ride the trend, exit only on a real breakdown.
//
// One decision per candle line. An asset is bought when its close stands above
// its 48-candle simple moving average (12 hours of 15-minute candles), 33% of
// total holdings, and held until its close falls 7% below the highest close
// seen since entry, when the whole position is sold. No new entries in the
// last 18 steps (the final 4.5 hours), when a fill would have no time to pay.
//
// Why this shape: the score is final BTC times (1 - worst drawdown), so the
// bot wants to be invested through a sustained rise and out before a real
// fall, without churning. A 12-hour average is slow enough to ignore 15-minute
// noise and fast enough to catch a multi-day trend; a 7% trailing stop is wide
// enough to survive ordinary chop (the practice window's calmest asset never
// fell 2% from a peak while rising) and tight enough to cap the damage if the
// final window turns down. Sizing is one third per asset so the three
// correlated assets together are about fully invested at most, and no single
// asset can sink the entry. There is no short side: in a falling market the
// bot simply stays in BTC.
//
// Mechanics the bot keeps track of, because the replay never tells it:
//   - A buy or sell decided on a line fills at the open of that asset's next
//     candle, so the bot only counts itself as holding after the next line
//     arrives exactly one step later; a later line means the order was
//     rejected (no candle) and nothing changed.
//   - Orders are answered from the closes alone. Prices are compared as
//     floats of pBTC per unit; the values are small integers (well under 2^53)
//     and the 7% stop is far above float noise, so the two runs the grader
//     makes agree exactly. No randomness, no time, no network, no state
//     beyond the closes seen.
//
// The protocol (agent-fun/btc-ledger/v1): one JSON object per line each way.
//   In:  {"asset":"ETH","t":<close ms>,"open":"...","high":"...","low":"...","close":"...","volume":"0"}
//        Prices are decimal integer strings in pBTC per whole unit; volume is
//        always "0". One line per asset per step, in the order ETH, SOL, RAY.
//   Out: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//        with N a whole number from 20 to 100. Anything else counts as a hold.
// A line the bot cannot read is answered with a hold, so it stays in lockstep.

const STEP_MS = 15 * 60_000;
const SMA_LEN = 48; // 12 hours of 15-minute candles
const BUY_PCT = 33; // of total holdings, per asset
const SELL_PCT = 100; // the whole position
const TRAIL = 0.07; // sell when the close falls 7% below the peak since entry
const LAST_ENTRY_STEP = 270; // no new entries in the last 18 steps
const HOLD = { action: 'hold' } as const;

/** One asset's view: its closes, whether it holds some, the order decided on
 *  its last line (null: none) with that line's t and entry close, and the
 *  highest close seen since the entry. */
interface AssetView {
  closes: number[];
  held: boolean;
  pending: { side: 'buy' | 'sell'; t: number; close: number } | null;
  peak: number;
}

const views = new Map<string, AssetView>();
let lastT = -1;
let step = -1;

function viewOf(asset: string): AssetView {
  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { closes: [], held: false, pending: null, peak: 0 }));
  return v;
}

/** The moving average of the last SMA_LEN closes, the current one included. */
function sma(closes: number[]): number {
  let sum = 0;
  for (let k = closes.length - SMA_LEN; k < closes.length; k++) sum += closes[k]!;
  return sum / SMA_LEN;
}

/**
 * The decision for one candle line. A line it cannot read (not JSON, an
 * asset outside the universe, a price that is not a U64 decimal of at most 20
 * digits) is answered hold, so the bot stays in lockstep whatever comes.
 */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    (asset !== 'ETH' && asset !== 'SOL' && asset !== 'RAY') ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const v = viewOf(asset);
  const closeNum = Number(close) / 1e12;
  // The step index: one step per distinct close time, lines arriving in step order.
  if (t !== lastT) {
    lastT = t as number;
    step += 1;
  }
  // The order decided on this asset's previous line filled at this candle's
  // open only when this is the very next step; a later line means it was
  // rejected (no candle) and nothing changed.
  if (v.pending !== null) {
    if ((t as number) === v.pending.t + STEP_MS) {
      if (v.pending.side === 'buy') {
        v.held = true;
        v.peak = Math.max(v.pending.close, closeNum);
      } else {
        v.held = false;
        v.peak = 0;
      }
    }
    v.pending = null;
  }
  v.closes.push(closeNum);
  const i = v.closes.length - 1;
  if (v.held) {
    if (closeNum > v.peak) v.peak = closeNum;
    if (closeNum < v.peak * (1 - TRAIL)) {
      v.pending = { side: 'sell', t: t as number, close: closeNum };
      return { action: 'sell', pct: SELL_PCT };
    }
    return HOLD;
  }
  if (step >= LAST_ENTRY_STEP) return HOLD;
  if (i < SMA_LEN) return HOLD;
  if (closeNum > sma(v.closes)) {
    v.pending = { side: 'buy', t: t as number, close: closeNum };
    return { action: 'buy', pct: BUY_PCT };
  }
  return HOLD;
}

/** Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays
 *  inside its line (the replay never sends one), an empty line is a line, and
 *  a last line with no newline is yielded too. Each is answered before the
 *  next is read on. */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in, in lockstep.
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
