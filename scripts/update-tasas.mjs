#!/usr/bin/env node
/**
 * Actualiza tasas.json diariamente con la tasa oficial del BCV y Binance P2P (USDT/VES).
 * Uso: node scripts/update-tasas.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TASAS_FILE = path.resolve(__dirname, '..', 'tasas.json');

function caracasDateISO() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${m.year}-${m.month}-${m.day}`;
}

async function fetchJson(url, opts = {}, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function getBcvRate() {
  // Fuente primaria: ve.dolarapi.com
  try {
    const d = await fetchJson('https://ve.dolarapi.com/v1/dolares/oficial');
    const val = Number(d?.promedio || d?.venta || d?.compra);
    if (val > 1) return Number(val.toFixed(4));
  } catch (e) {
    console.warn('BCV primaria (dolarapi) falló:', e.message);
  }
  // Respaldo: pydolarve
  try {
    const d = await fetchJson('https://pydolarve.org/api/v2/dollar?page=bcv');
    const val = Number(d?.monitors?.usd?.price);
    if (val > 1) return Number(val.toFixed(4));
  } catch (e) {
    console.warn('BCV respaldo (pydolarve) falló:', e.message);
  }
  return 0;
}

async function getBinanceP2PRate() {
  // Fuente primaria: Binance P2P público (mediana de top 5 anuncios SELL USDT/VES)
  try {
    const d = await fetchJson('https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
      body: JSON.stringify({
        asset: 'USDT',
        fiat: 'VES',
        merchantCheck: true,
        page: 1,
        rows: 5,
        tradeType: 'SELL',
        publisherType: null,
      }),
    });
    const prices = (d?.data || [])
      .map((x) => Number(x?.adv?.price))
      .filter((n) => Number.isFinite(n) && n > 1)
      .sort((a, b) => a - b);
    if (prices.length) {
      const mid = Math.floor(prices.length / 2);
      const med = prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
      return Number(med.toFixed(4));
    }
  } catch (e) {
    console.warn('Binance P2P primaria falló:', e.message);
  }
  // Respaldo: ve.dolarapi.com paralelo
  try {
    const d = await fetchJson('https://ve.dolarapi.com/v1/dolares/paralelo');
    const val = Number(d?.promedio || d?.venta || d?.compra);
    if (val > 1) return Number(val.toFixed(4));
  } catch (e) {
    console.warn('Binance respaldo (dolarapi paralelo) falló:', e.message);
  }
  return 0;
}

async function main() {
  const existing = fs.existsSync(TASAS_FILE)
    ? JSON.parse(fs.readFileSync(TASAS_FILE, 'utf8'))
    : { updatedAt: '', source: 'BCV + Binance P2P', tasas: [] };

  const list = Array.isArray(existing.tasas) ? existing.tasas : [];
  const today = caracasDateISO();
  const prev = list[list.length - 1] || { bcv: 0, binance: 0 };

  const [bcvFetched, binanceFetched] = await Promise.all([getBcvRate(), getBinanceP2PRate()]);
  const bcv = bcvFetched || prev.bcv || 0;
  const binance = binanceFetched || prev.binance || 0;

  if (!bcv && !binance) {
    throw new Error('No se pudo obtener ninguna tasa (BCV ni Binance P2P).');
  }

  const brecha = bcv > 0 && binance > 0 ? Number((((binance - bcv) / bcv) * 100).toFixed(2)) : 0;
  const entry = { fecha: today, bcv, binance, brecha };

  const idx = list.findIndex((r) => r.fecha === today);
  if (idx >= 0) list[idx] = entry;
  else list.push(entry);

  list.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));

  const out = {
    updatedAt: new Date().toISOString(),
    source: 'BCV + Binance P2P',
    tasas: list,
  };
  fs.writeFileSync(TASAS_FILE, JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log('tasas.json actualizado:', entry, '(total:', list.length, 'registros)');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
