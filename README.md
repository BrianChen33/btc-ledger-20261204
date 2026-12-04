# BTC Ledger bot

Entry for the [make.fun](https://make.fun) bounty
[BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4).

A trend-following trading bot: it starts with 1 BTC of paper money, trades
ETH, SOL and RAY quoted in BTC on 15-minute candles, and is scored on the BTC
it finishes with times (1 − worst drawdown). See [STRATEGY.md](STRATEGY.md)
for the design.

- `main.ts` — the bot (Node 22, reads candle lines on stdin, answers one
  decision line per candle).
- Practice-window replay: score **1.0595 BTC** (final 1.0863, worst drawdown
  2.46%, 3 trades).
