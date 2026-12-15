// Build Record: read a part photo with Gemini (brand / model / spec / serial). Admin only, read-only, saves nothing.
function Brec_ai_(ctx, p) {
  var key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  must_(key, 'Gemini key nathi.');
  var x = idx_('BREC_PARTS', 'PartID')[str_(p.partId)];
  must_(x && x.FileID, 'Photo not found.');
  var img = null;
  try {
    var tr = UrlFetchApp.fetch('https://drive.google.com/thumbnail?id=' + x.FileID + '&sz=w1280', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (tr.getResponseCode() === 200 && tr.getBlob().getBytes().length > 1500) img = { mime: 'image/jpeg', b64: Utilities.base64Encode(tr.getBlob().getBytes()) };
  } catch (e) { img = null; }
  if (!img) { var b = DriveApp.getFileById(x.FileID).getBlob(); img = { mime: b.getContentType(), b64: Utilities.base64Encode(b.getBytes()) }; }
  var prompt = 'This is a photo of a computer part (' + str_(x.Part) + '). Read the label/print on it. Return JSON only: {"brand":"","model":"","spec":"","serial":""}. spec = capacity/speed/type like "8GB DDR4 2666MHz" or "128GB SSD SATA" or "i5-8400T". serial = the serial number printed on the label, not part number. Use "" when not visible. Do not guess.';
  var bs = {}; try { products_().forEach(function (q) { var n = String(q.Brand || '').trim(); if (n && n.length < 20) bs[n] = 1; }); } catch (e) { }
  var bl = Object.keys(bs).slice(0, 80).join(', ');
  if (bl) prompt += ' Logos are often stylised (for example "EVM" can look like "GVM" or "CVM"). Our shop sells these brands: ' + bl + '. If the logo looks like one of them, return that exact brand name.';
  prompt += ' The label or sticker may be turned sideways or upside down: read text in every direction. Our shop puts its own white sticker with a barcode and a code like CC261209-MRELS (CC + 6 digits + dash + 5 letters) printed under the part name. If such a code is visible, return it as serial.';
  var o = chalGemini_(key, [img], prompt, true) || {};
  return { brand: str_(o.brand).slice(0, 40), model: str_(o.model).slice(0, 60), spec: str_(o.spec).slice(0, 60), serial: str_(o.serial).slice(0, 60) };
}

// pick a live Gemini flash model (the hard-coded one can be retired); cached in Script Properties
function gemModel_(key, force) {
  var sp = PropertiesService.getScriptProperties(), m = sp.getProperty('GEMINI_MODEL');
  if (m && !force) return m;
  var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { muteHttpExceptions: true, headers: { 'x-goog-api-key': key } });
  must_(r.getResponseCode() === 200, 'Gemini model list nathi mali (' + r.getResponseCode() + ').');
  var best = '', bv = -1;
  (JSON.parse(r.getContentText()).models || []).forEach(function (x) {
    var n = String(x.name || '').replace('models/', ''), mm = n.match(/^gemini-(\d+(?:\.\d+)?)-flash$/);
    if (mm && (x.supportedGenerationMethods || []).indexOf('generateContent') >= 0 && +mm[1] > bv) { bv = +mm[1]; best = n; }
  });
  must_(best, 'Gemini flash model nathi mal yu.');
  sp.setProperty('GEMINI_MODEL', best); return best;
}
function gemUrl_(key, force) { return 'https://generativelanguage.googleapis.com/v1beta/models/' + gemModel_(key, force) + ':generateContent'; }
