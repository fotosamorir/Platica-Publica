/**
 * Platica Publica — Backend privado de estadísticas anónimas (Platica_Stats v1.1.0)
 *
 * PRIVACIDAD:
 * - Solo escritura desde la app (doPost con Content-Type: text/plain).
 * - doGet NUNCA devuelve datos de la hoja.
 * - No almacena nombres de personas, correos, teléfonos, cédulas ni descripciones.
 * - Registra nombres limpios de cuentas personalizadas y categorías personalizadas,
 *   modo de acceso (Google vs Local), etapa máxima alcanzada en la app y preferencia
 *   de exclusión de datos anónimos (comparte_datos = SI | NO).
 *
 * ACTUALIZACIÓN EN APPS SCRIPT:
 * Implementar -> Gestionar implementaciones -> Editar (lápiz) -> Versión: Nueva versión -> Implementar
 * (mantiene intacta la misma URL /exec y migra cabeceras automáticamente sin borrar filas).
 */

var TZ = 'America/Caracas';

var EVENT_HEADERS = [
  'fecha_utc', 'fecha_ve', 'anon_id', 'evento', 'tipo', 'tipo_registro',
  'cuenta', 'moneda', 'monto_usd', 'tramo_usd', 'categoria', 'es_cat_custom',
  'usa_ia', 'plataforma', 'pwa_instalada', 'detalle',
  'es_cuenta_custom', 'modo_acceso', 'etapa'
];

var USER_HEADERS = [
  'anon_id', 'primera_vez', 'ultima_actividad', 'eventos_totales', 'cuentas_activas',
  'usa_ia', 'plataforma', 'pwa_instalada', 'mes_resumen',
  'ingresos_mes_usd', 'tramo_ingresos', 'egresos_mes_usd', 'tramo_egresos',
  'modo_acceso', 'etapa_max', 'comparte_datos'
];

function setupAdminKey() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('ADMIN_KEY');
  if (!key) {
    key = 'platica-admin-' + Utilities.getUuid().replace(/-/g, '').slice(0, 20);
    props.setProperty('ADMIN_KEY', key);
  }
  Logger.log('ADMIN_KEY (solo para tu visualizador local): ' + key);
  return key;
}

function doGet() {
  return jsonOut_({ ok: true, service: 'Platica_Stats', version: 'v1.1.0', mode: 'insert-only' });
}

function sheetToObjects_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  var vals = sheet.getDataRange().getValues();
  var headers = vals[0].map(function (h) { return String(h).trim(); });
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      if (!headers[j]) continue;
      var v = vals[i][j];
      if (v instanceof Date) v = Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
      obj[headers[j]] = v;
    }
    out.push(obj);
  }
  return out;
}

function ensureHeaders_(sheet, expected) {
  if (!sheet) return;
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(expected);
    styleHeader_(sheet, expected.length);
    sheet.setFrozenRows(1);
    return;
  }
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var current = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (x) { return String(x || '').trim(); });
  var changed = false;
  for (var i = 0; i < expected.length; i++) {
    if (current.indexOf(expected[i]) === -1) {
      current.push(expected[i]);
      changed = true;
    }
  }
  if (changed) {
    sheet.getRange(1, 1, 1, current.length).setValues([current]);
    styleHeader_(sheet, current.length);
  }
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    if (raw.length > 4096) return jsonOut_({ ok: false, error: 'Payload demasiado grande' });
    var p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return jsonOut_({ ok: false, error: 'Payload inválido' });

    if (p.action === 'admin_read') {
      var adminKey = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
      if (!adminKey || !p.adminKey || String(p.adminKey) !== adminKey) {
        return jsonOut_({ ok: false, error: 'No autorizado' });
      }
      var ssR = SpreadsheetApp.getActiveSpreadsheet();
      return jsonOut_({
        ok: true,
        version: 'v1.1.0',
        generatedAt: new Date().toISOString(),
        eventos: sheetToObjects_(ssR.getSheetByName('Eventos')),
        usuarios: sheetToObjects_(ssR.getSheetByName('Usuarios'))
      });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var evSheet = ss.getSheetByName('Eventos');
    var usSheet = ss.getSheetByName('Usuarios');
    if (!evSheet || !usSheet) {
      setupStatsSheet();
      evSheet = ss.getSheetByName('Eventos');
      usSheet = ss.getSheetByName('Usuarios');
    } else {
      ensureHeaders_(evSheet, EVENT_HEADERS);
      ensureHeaders_(usSheet, USER_HEADERS);
    }

    var now = new Date();
    var fechaUtc = now.toISOString();
    var fechaVe = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
    var anonId = cleanId_(p.anonId);
    if (!anonId) return jsonOut_({ ok: false, error: 'anonId requerido' });

    // Registro exclusivo de preferencia de privacidad (cuando el usuario niega o reactiva compartir datos anónimos)
    if (p.action === 'telemetry_consent') {
      var consent = String(p.consent || 'NO').toUpperCase() === 'SI' ? 'SI' : 'NO';
      var lockC = LockService.getScriptLock();
      lockC.waitLock(10000);
      try {
        upsertConsentOnly_(usSheet, {
          anonId: anonId,
          fechaVe: fechaVe,
          consent: consent,
          modoAcceso: cleanAuthMode_(p.authMode),
          plataforma: cleanShort_(p.platform || '', 24),
          pwaInst: p.isStandalone ? 'SI' : 'NO'
        });
      } finally {
        lockC.releaseLock();
      }
      return jsonOut_({ ok: true, consent: consent });
    }

    var evento = cleanShort_(p.event || 'ping', 40);
    var tipo = cleanShort_(p.tipo || '', 30);
    var tipoRegistro = cleanShort_(p.regType || '', 24); // captura | voz | texto | manual
    var cuenta = cleanAccount_(p.account || '', 48); // catálogo o nombre limpio de cuenta personalizada
    var esCuentaCustom = p.isCustomAccount ? 'SI' : 'NO';
    var moneda = cleanShort_(p.currency || '', 12); // VES | USD | USDT | USDC
    var montoUsd = num_(p.amountUsd);
    var tramoUsd = bucketUsd_(montoUsd);
    var categoria = cleanCategory_(p.category || '', 60); // catálogo o nombre creado por usuario
    var esCatCustom = p.isCustomCategory ? 'SI' : 'NO';
    var usaIa = p.hasAiKey ? 'SI' : 'NO';
    var plataforma = cleanShort_(p.platform || '', 24); // iOS | Android | Desktop
    var pwaInst = p.isStandalone ? 'SI' : 'NO';
    var detalle = cleanShort_(p.detail || '', 60);
    var modoAcceso = cleanAuthMode_(p.authMode || (evento === 'login' ? detalle : ''));
    var etapa = cleanShort_(p.userStage || '', 48);

    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      evSheet.appendRow([
        fechaUtc, fechaVe, anonId, evento, tipo, tipoRegistro,
        cuenta, moneda, montoUsd, tramoUsd, categoria, esCatCustom,
        usaIa, plataforma, pwaInst, detalle,
        esCuentaCustom, modoAcceso, etapa
      ]);

      upsertUser_(usSheet, {
        anonId: anonId,
        fechaVe: fechaVe,
        cuentasActivas: cleanShort_(p.activeAccounts || '', 240),
        usaIa: usaIa,
        plataforma: plataforma,
        pwaInst: pwaInst,
        mesResumen: cleanShort_(p.month || fechaVe.slice(0, 7), 7),
        ingresosMesUsd: p.monthlyIncomeUsd !== undefined ? num_(p.monthlyIncomeUsd) : null,
        egresosMesUsd: p.monthlyExpenseUsd !== undefined ? num_(p.monthlyExpenseUsd) : null,
        modoAcceso: modoAcceso,
        etapa: etapa,
        comparteDatos: 'SI'
      });
    } finally {
      lock.releaseLock();
    }

    return jsonOut_({ ok: true });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message || err) });
  }
}

function stageRank_(s) {
  var t = String(s || '').toLowerCase();
  if (t.indexOf('6.') === 0 || t.indexOf('export') >= 0) return 6;
  if (t.indexOf('5.') === 0 || t.indexOf('recurrente') >= 0) return 5;
  if (t.indexOf('4.') === 0 || t.indexOf('registr') >= 0) return 4;
  if (t.indexOf('3.') === 0 || t.indexOf('personaliz') >= 0) return 3;
  if (t.indexOf('2.') === 0 || t.indexOf('onboarding') >= 0) return 2;
  if (t.indexOf('1.') === 0 || t.indexOf('bienvenida') >= 0) return 1;
  return 0;
}

function cleanAuthMode_(m) {
  var t = String(m || '').trim().toLowerCase();
  if (t === 'google') return 'Google';
  if (t === 'local' || t === 'guest') return 'Local';
  return '';
}

function upsertConsentOnly_(sheet, u) {
  var lastRow = sheet.getLastRow();
  var foundRow = -1;
  if (lastRow >= 2) {
    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === u.anonId) { foundRow = i + 2; break; }
    }
  }
  if (foundRow === -1) {
    sheet.appendRow([
      u.anonId, u.fechaVe, u.fechaVe, 0, '',
      'NO', u.plataforma || '', u.pwaInst || 'NO', u.fechaVe.slice(0, 7),
      0, '<$100', 0, '<$100',
      u.modoAcceso || '', '1. Solo bienvenida', u.consent
    ]);
  } else {
    var row = sheet.getRange(foundRow, 1, 1, 16).getValues()[0];
    var modo = u.modoAcceso || row[13] || '';
    var etapa = row[14] || '1. Solo bienvenida';
    sheet.getRange(foundRow, 3, 1, 1).setValue(u.fechaVe);
    sheet.getRange(foundRow, 14, 1, 3).setValues([[modo, etapa, u.consent]]);
  }
}

function upsertUser_(sheet, u) {
  var lastRow = sheet.getLastRow();
  var foundRow = -1;
  if (lastRow >= 2) {
    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === u.anonId) { foundRow = i + 2; break; }
    }
  }
  if (foundRow === -1) {
    var inc = u.ingresosMesUsd !== null ? u.ingresosMesUsd : 0;
    var exp = u.egresosMesUsd !== null ? u.egresosMesUsd : 0;
    sheet.appendRow([
      u.anonId, u.fechaVe, u.fechaVe, 1, u.cuentasActivas,
      u.usaIa, u.plataforma, u.pwaInst, u.mesResumen,
      inc, bucketUsd_(inc), exp, bucketUsd_(exp),
      u.modoAcceso || '', u.etapa || '1. Solo bienvenida', u.comparteDatos || 'SI'
    ]);
  } else {
    var row = sheet.getRange(foundRow, 1, 1, 16).getValues()[0];
    var eventosTotales = (Number(row[3]) || 0) + 1;
    var cuentas = u.cuentasActivas || row[4];
    var usaIa = u.usaIa === 'SI' ? 'SI' : (row[5] || 'NO');
    var plat = u.plataforma || row[6];
    var pwa = u.pwaInst === 'SI' ? 'SI' : (row[7] || 'NO');
    var mes = u.mesResumen || row[8];
    var inc2 = u.ingresosMesUsd !== null ? u.ingresosMesUsd : (Number(row[9]) || 0);
    var exp2 = u.egresosMesUsd !== null ? u.egresosMesUsd : (Number(row[11]) || 0);
    var prevModo = String(row[13] || '');
    var modo = u.modoAcceso === 'Google' ? 'Google' : (u.modoAcceso || prevModo);
    var prevEtapa = String(row[14] || '');
    var bestEtapa = stageRank_(u.etapa) >= stageRank_(prevEtapa) ? (u.etapa || prevEtapa) : prevEtapa;
    var comparte = u.comparteDatos || row[15] || 'SI';
    sheet.getRange(foundRow, 3, 1, 14).setValues([[
      u.fechaVe, eventosTotales, cuentas, usaIa, plat, pwa,
      mes, inc2, bucketUsd_(inc2), exp2, bucketUsd_(exp2),
      modo, bestEtapa, comparte
    ]]);
  }
}

function setupStatsSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Eventos
  var ev = getOrCreate_(ss, 'Eventos');
  ensureHeaders_(ev, EVENT_HEADERS);

  // 2. Usuarios
  var us = getOrCreate_(ss, 'Usuarios');
  ensureHeaders_(us, USER_HEADERS);

  // 3. Dashboard_KPIs
  var dash = getOrCreate_(ss, 'Dashboard_KPIs');
  dash.clear();

  var kpis = [
    ['PLATICA PUBLICA — PANEL PRIVADO DE ESTADÍSTICAS (v1.1.0)', '', ''],
    ['Métrica', 'Valor', 'Nota'],
    ['Total usuarios únicos', '=COUNTA(Usuarios!A2:A)', 'Identificados solo por UUID anónimo'],
    ['Usuarios con Google', '=COUNTIF(Usuarios!N2:N, "Google")', 'Iniciaron sesión con Google'],
    ['Usuarios en modo Local', '=COUNTIF(Usuarios!N2:N, "Local")', 'Usan la app sin cuenta Google'],
    ['Negaron compartir datos anónimos', '=COUNTIF(Usuarios!P2:P, "NO")', 'Desactivaron telemetría en Ajustes'],
    ['Usuarios activos hoy (DAU)', '=COUNTIF(Usuarios!C2:C, TEXT(TODAY(),"yyyy-mm-dd"))', 'Fecha Venezuela'],
    ['Usuarios activos 7 días (WAU)', '=COUNTIFS(Usuarios!C2:C, ">="&TEXT(TODAY()-7,"yyyy-mm-dd"))', 'Últimos 7 días'],
    ['Usuarios activos 30 días (MAU)', '=COUNTIFS(Usuarios!C2:C, ">="&TEXT(TODAY()-30,"yyyy-mm-dd"))', 'Últimos 30 días'],
    ['Usuarios con Gemini AI configurada (%)', '=IFERROR(COUNTIF(Usuarios!F2:F,"SI")/COUNTA(Usuarios!A2:A),0)', 'Adopción de IA (BYOK)'],
    ['Usuarios con PWA instalada (%)', '=IFERROR(COUNTIF(Usuarios!H2:H,"SI")/COUNTA(Usuarios!A2:A),0)', 'Modo standalone'],
    ['', '', ''],
    ['INGRESOS Y EGRESOS MENSUALES (USD EQUIV.)', 'Ingresos', 'Egresos'],
    ['Promedio mensual por usuario (USD)', '=IFERROR(AVERAGEIF(Usuarios!J2:J,">0"),0)', '=IFERROR(AVERAGEIF(Usuarios!L2:L,">0"),0)'],
    ['Mediana mensual por usuario (USD)', '=IFERROR(MEDIAN(FILTER(Usuarios!J2:J,Usuarios!J2:J>0)),0)', '=IFERROR(MEDIAN(FILTER(Usuarios!L2:L,Usuarios!L2:L>0)),0)'],
    ['Usuarios < $100', '=COUNTIF(Usuarios!K2:K,"<$100")', '=COUNTIF(Usuarios!M2:M,"<$100")'],
    ['Usuarios +$100 ($100–$299)', '=COUNTIF(Usuarios!K2:K,"+$100")', '=COUNTIF(Usuarios!M2:M,"+$100")'],
    ['Usuarios +$300 ($300–$499)', '=COUNTIF(Usuarios!K2:K,"+$300")', '=COUNTIF(Usuarios!M2:M,"+$300")'],
    ['Usuarios +$500 ($500–$999)', '=COUNTIF(Usuarios!K2:K,"+$500")', '=COUNTIF(Usuarios!M2:M,"+$500")'],
    ['Usuarios +$1000 ($1000–$1999)', '=COUNTIF(Usuarios!K2:K,"+$1000")', '=COUNTIF(Usuarios!M2:M,"+$1000")'],
    ['Usuarios +$2000', '=COUNTIF(Usuarios!K2:K,"+$2000")', '=COUNTIF(Usuarios!M2:M,"+$2000")'],
  ];
  dash.getRange(1, 1, kpis.length, 3).setValues(kpis);
  dash.getRange(1, 1, 1, 3).setFontWeight('bold').setFontSize(13).setBackground('#1b120c').setFontColor('#ff9d3b');
  dash.getRange(2, 1, 1, 3).setFontWeight('bold').setBackground('#2d1e14').setFontColor('#ffffff');
  dash.getRange(13, 1, 1, 3).setFontWeight('bold').setBackground('#2d1e14').setFontColor('#ffffff');
  dash.getRange('B10:B11').setNumberFormat('0.0%');
  dash.getRange('B14:C15').setNumberFormat('$#,##0.00');

  dash.getRange('E2').setValue('TOP CUENTAS / BANCOS (INCL. PERSONALIZADAS)').setFontWeight('bold');
  dash.getRange('E3').setFormula('=IFERROR(QUERY(Eventos!G2:Q,"select G, Q, count(G) where G <> \'\' group by G, Q order by count(G) desc limit 20 label G \'Cuenta\', Q \'Custom\', count(G) \'Registros\'"),"Sin datos aún")');

  dash.getRange('I2').setValue('HASTA DÓNDE LLEGAN LOS USUARIOS (ETAPA)').setFontWeight('bold');
  dash.getRange('I3').setFormula('=IFERROR(QUERY(Usuarios!O2:O,"select O, count(O) where O <> \'\' group by O order by O asc label O \'Etapa\', count(O) \'Usuarios\'"),"Sin datos aún")');

  dash.getRange('L2').setValue('MODO DE ACCESO (GOOGLE VS LOCAL)').setFontWeight('bold');
  dash.getRange('L3').setFormula('=IFERROR(QUERY(Usuarios!N2:N,"select N, count(N) where N <> \'\' group by N order by count(N) desc label N \'Acceso\', count(N) \'Usuarios\'"),"Sin datos aún")');

  dash.getRange('E24').setValue('TOP CATEGORÍAS (INCL. PERSONALIZADAS)').setFontWeight('bold');
  dash.getRange('E25').setFormula('=IFERROR(QUERY(Eventos!K2:L,"select K, L, count(K) where K <> \'\' group by K, L order by count(K) desc limit 25 label K \'Categoría\', L \'Custom\', count(K) \'Usos\'"),"Sin datos aún")');

  dash.getRange('I24').setValue('USO DE FUNCIONES Y EXPORTACIONES').setFontWeight('bold');
  dash.getRange('I25').setFormula('=IFERROR(QUERY(Eventos!D2:P,"select D, P, count(D) where D <> \'\' group by D, P order by count(D) desc limit 20 label D \'Evento\', P \'Detalle\', count(D) \'Veces\'"),"Sin datos aún")');

  dash.autoResizeColumns(1, 16);
}

function getOrCreate_(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function styleHeader_(sheet, cols) {
  sheet.getRange(1, 1, 1, cols).setFontWeight('bold').setBackground('#1b120c').setFontColor('#ffffff');
}

function bucketUsd_(v) {
  var n = Number(v) || 0;
  if (n >= 2000) return '+$2000';
  if (n >= 1000) return '+$1000';
  if (n >= 500) return '+$500';
  if (n >= 300) return '+$300';
  if (n >= 100) return '+$100';
  return '<$100';
}

function num_(v) {
  var n = Number(v);
  return isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function cleanId_(s) {
  return String(s || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function defangFormula_(t) {
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function cleanShort_(s, max) {
  var t = String(s || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(t)) return '[redacted]';
  return defangFormula_(t).slice(0, max || 48);
}

function cleanAccount_(s, max) {
  var t = String(s || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!t) return '';
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(t)) return 'Cuenta personalizada';
  t = t.replace(/\d{6,}/g, '').trim();
  if (!t) return 'Cuenta personalizada';
  return defangFormula_(t).slice(0, max || 48);
}

function cleanCategory_(s, max) {
  var t = String(s || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(t)) return 'Personalizada';
  return defangFormula_(t).slice(0, max || 60);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
