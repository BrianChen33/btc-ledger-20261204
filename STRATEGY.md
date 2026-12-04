# BTC Ledger bot: ride the trend, exit only on a real breakdown

## The idea

The score is final BTC times (1 − worst drawdown). The bot wants to be
invested through a sustained rise and out before a real fall, without
churning. So it is a slow trend follower with a wide trailing stop:

- **Entry:** an asset's close above its 48-candle simple moving average
  (12 hours of 15-minute candles) buys 33% of total holdings in that asset.
- **Exit:** the whole position is sold when the close falls 7% below the
  highest close seen since entry.
- **No new entries** in the last 18 steps (the final 4.5 hours), when a fill
  would have no time to pay.
- **No short side:** in a falling market the bot simply stays in BTC.

## Why these numbers

- The practice window (Dec 1–4) rose steadily in all three assets
  (ETH +9.5%, SOL +7.1%, RAY +9.9% vs BTC) with high correlation, and the
  leaderboard's top entries all made 1–5 trades for scores of 1.056–1.070.
  Being invested through the rise matters far more than timing entries.
- A 12-hour average is slow enough to ignore 15-minute noise and fast
  enough to catch a multi-day trend. A 7% trailing stop is wide enough to
  survive ordinary chop (the practice window's calmest asset never fell 2%
  from a peak while rising) and tight enough to cap the damage if the final
  window turns down: replayed on the practice window run backwards (a
  mirror-image downtrend), this bot keeps 0.978 of its BTC, against 0.822
  for buy-and-hold.
- Sizing is one third per asset so the three correlated assets together are
  about fully invested at most, and no single asset can sink the entry.

## What it costs to be wrong

- In a flat window the bot gives back roughly 1–1.5% to whipsaws and fees
  (the first half of the practice window, which was flat, replayed at 0.984).
- In a steady downtrend it loses about 2% (mirror-window replay: 0.978).
- In a steady uptrend it keeps about 1.06 (practice-window replay: 1.0595,
  final BTC 1.0863, worst drawdown 2.46%, 3 trades — one per asset, all held
  to the end).

## Mechanics

- A buy or sell decided on a line fills at the open of that asset's next
  candle, so the bot only counts itself as holding after the next line
  arrives exactly one step later; a later line means the order was rejected
  (no candle) and nothing changed.
- Everything is decided from closes alone, deterministically: no randomness,
  no clock, no network, no state beyond the closes seen.
