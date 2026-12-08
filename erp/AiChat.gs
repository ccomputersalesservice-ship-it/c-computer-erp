/* ===== Voice/Chat AI Assistant (Gemini free key; read-only). The browser sends the question + short history + FACTS taken
   from the ERP; this function only turns them into a natural short answer. Key stays in Script Properties (never in the browser). ===== */
var AI_SYS = 'You are the voice business assistant of C COMPUTER, a computer and laptop shop in Katargam, Surat. The owner is Yogesh. ' +
  'Answer ONLY from the FACTS below (live ERP data). Never invent numbers, names or stock. If the FACTS do not contain the answer, say clearly that you do not have that data and say what to ask instead. NEVER say that something is zero, none or not done unless the FACTS state it. ' +
  'Be natural, short (1 to 3 sentences) and practical, like a human business manager. Reply in the language of the last user message: Gujarati, Hindi, English or mixed Gujlish. ' +
  'Understand follow-up questions from the earlier messages. Write rupees as digits with the rupee sign. ' +
  'Return ONLY JSON: {"show":"...","say":"..."}. "show" = the reply in the same language but written in ROMAN (English) letters. ' +
  '"say" = the same reply written in the native script (Gujarati script for Gujarati, Devanagari for Hindi, plain English for English) so a text-to-speech voice can read it.';

function Ai_chat_(ctx, p) {
  var key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) return { nokey: true };
  var msgs = (p.msgs || []).slice(-10).map(function (m) { return { role: m.r === 'model' ? 'model' : 'user', parts: [{ text: str_(m.t).slice(0, 800) }] }; });
  must_(msgs.length && msgs[msgs.length - 1].role === 'user', 'Kai puchho.');
  var admin = ctx.role === 'ADMIN';
  var sys = AI_SYS + '\nUser role: ' + (admin ? 'OWNER (can see everything).' : 'STAFF. NEVER reveal cost, profit, purchase price, vendor dues, customer udhar or any money total, even if it appears in FACTS; say it is for the owner only.') +
    '\nToday: ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm') + '\nFACTS:\n' + str_(p.facts).slice(0, 6000);
  var tdy = today_(), ex = '';
  try {
    var ser = all_('SERIAL_REGISTER').filter(function (x) { return String(x.CreatedAt).indexOf(tdy) === 0 && x.Status !== 'Deleted'; }),
      purs = all_('PURCHASES').filter(function (h) { return h.Status !== 'Deleted' && String(h.CreatedAt).indexOf(tdy) === 0; });
    ex = '\nToday (' + tdy + ') in ERP: ' + ser.length + ' serial numbers / stock items created today; ' + purs.length + ' purchase bills entered today' + (purs.length ? ' (' + purs.slice(0, 8).map(function (h) { return h.Vendor + ' ' + h.PurchaseID; }).join(', ') + ')' : '') + '.';
  } catch (e) { }
  sys += ex;
  var gc = { temperature: 0.3, responseMimeType: 'application/json', maxOutputTokens: 600 };
  var body = { systemInstruction: { parts: [{ text: sys }] }, contents: msgs, generationConfig: Object.assign({ thinkingConfig: { thinkingBudget: 0 } }, gc) };
  var body0 = { systemInstruction: { parts: [{ text: sys }] }, contents: msgs, generationConfig: gc };
  var names = gemList_(key).slice().sort(function (a, b) { return (/lite/.test(b) ? 1 : 0) - (/lite/.test(a) ? 1 : 0); }), r = null, code = 0, i, t0 = Date.now();
  function go(n, b) { return UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + n + ':generateContent', { method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key }, payload: JSON.stringify(b) }); }
  for (i = 0; i < names.length && i < 3 && (i === 0 || Date.now() - t0 < 25000); i++) {
    r = go(names[i], body); code = r.getResponseCode();
    if (code === 400) { r = go(names[i], body0); code = r.getResponseCode(); }
    if (code === 200) break;
  }
  must_(code !== 429, 'AI ni aaj ni free limit puri thai. Thodi var pachhi try karo.');
  must_(code === 200, 'AI jawab na api shaki (' + code + ').');
  var t = '';
  try { t = JSON.parse(r.getContentText()).candidates[0].content.parts.map(function (x) { return x.text || ''; }).join(''); } catch (e) { t = ''; }
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  var o = null; try { o = JSON.parse(t); } catch (e) { o = null; }
  if (!o || !o.show) o = { show: t || 'Mane samjanyu nahi.', say: t || '' };
  audit_(ctx, 'AI_CHAT', 'ASSISTANT', '', str_(msgs[msgs.length - 1].parts[0].text).slice(0, 120));
  return { show: str_(o.show), say: str_(o.say || o.show) };
}
