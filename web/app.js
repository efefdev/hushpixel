import { MAX_MESSAGE, messageBytes } from './hushpixel.js';
import { initLens } from './lens.js?v=3';

document.documentElement.classList.add('js');
const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- i18n ----------

const TR = {
  'nav.skip': 'Uygulamaya geç', 'nav.how': 'Nasıl çalışır', 'nav.proof': 'Dayanıklılık', 'nav.faq': 'SSS',
  'hero.eyebrow': 'Açık kaynak · tarayıcında çalışır',
  'hero.t1': 'Bir fotoğrafla söyle.', 'hero.t2': 'Yalnızca o okusun.',
  'hero.lede': 'Hushpixel kısa bir mesajı herhangi bir fotoğrafın piksellerine şifreleyerek gömer. Fotoğraf hiç dokunulmamış gibi görünür, WhatsApp, Instagram ve Telegram’dan sağ çıkar ve yalnızca senin parolanla açılır.',
  'hero.cta': 'Mesaj gizle', 'hero.cta2': 'Nasıl çalıştığını gör',
  'fact.1': 'şifreleme', 'fact.2': 'görünmez değişim', 'fact.3': 'yükleme',
  'hero.lens': 'Fotoğrafın üzerinde gezin — mercek yalnızca anahtarın görebildiğini gösterir.',
  'studio.title': 'Stüdyo', 'tab.hide': 'Gizle', 'tab.reveal': 'Oku',
  'hide.photo': 'Fotoğraf', 'drop.title': 'Bırak, yapıştır ya da seç', 'drop.hint': 'JPEG · PNG · WebP',
  'drop.hint2': 'WhatsApp’tan ya da Telegram’dan indiği gibi olur',
  'hide.pass': 'Parola', 'pass.placeholder': 'Yalnızca alıcıyla paylaş', 'pass.generate': 'Üret',
  'pass.tip': 'En az dört rastgele kelime. Yüz yüze paylaş — asla fotoğrafın yanında gönderme.',
  'pass.showA': 'Parolayı göster', 'hide.msg': 'Mesaj', 'msg.placeholder': 'Akşam yedide kuzey kapısında buluşalım.',
  'hide.go': 'Mesajı gizle',
  'stage.empty': 'Fotoğrafın burada görünecek. Gizledikten sonra üzerinde sürükleyerek orijinalle karşılaştır — ya da mesajın nerede yaşadığını görmek için röntgeni aç.',
  'reveal.photo': 'Gelen fotoğraf', 'reveal.pass': 'Parola', 'reveal.go': 'Mesajı aç',
  'stage.empty2': 'Gizli mesaj burada açılacak.',
  'how.eyebrow': 'Kaputun altında', 'how.title': 'Sözlerinle fotoğraf arasında dört adım.',
  'how.1t': 'Şifrele', 'how.1': 'PBKDF2 (600 bin tur) parolanı AES-256-GCM anahtarına çevirir. Mesaj 128 bayta doldurulup mühürlenir — her görsel aynı boyutta bir çerçeve taşır.',
  'how.2t': 'Koru', 'how.2': 'Konvolüsyonel kod yapılandırılmış fazlalık ekler; böylece yumuşak kararlı Viterbi çözücü, bitlerin çoğu hasarlı gelse bile çerçeveyi yeniden kurar.',
  'how.3t': 'Yay', 'how.3': 'Her bit, normalize edilmiş 512 × 512 kopyanın anahtarla seçilen ~20 frekans katsayısına yayılır; çoğunlukla dokunun onu sakladığı yerlere.',
  'how.4t': 'Dayan', 'how.4': 'Okuma, gelen her şeyi yeniden normalize eder; küçültme, yeniden sıkıştırma ve ekran görüntüsü fark etmez. Anahtar olmadan hepsi sıradan sensör gürültüsü gibi görünür.',
  'proof.eyebrow': 'Ölçüldü, vaat edilmedi', 'proof.title': 'İnsanların gerçekten kullandığı uygulamalar için.',
  'proof.lede': '64 görsel — fotoğraflar, illüstrasyonlar ve arayüz görselleri — her biri 112 karakterlik bir mesajla aşağıdaki her dönüşümden geçirildi. Ölçüm aracı repoda.',
  'proof.us': 'Hushpixel — görünür bozulma yok', 'proof.them': 'Popüler bir stego uygulaması — görünür 8×8 bloklar',
  't.wa': 'WhatsApp benzeri · 1600 px · JPEG 75', 't.ig': 'Instagram benzeri · 1080 px · JPEG 70', 't.tg': 'Telegram benzeri · 1280 px · JPEG 80',
  't.q50': 'JPEG kalite 50', 't.half': '%50 küçültme + JPEG 75', 't.shot': 'Ekran görüntüsü benzeri ölçekleme', 't.double': 'İki kez sıkıştırma',
  'faq.title': 'Sorular',
  'faq.q1': 'Birisi mesaj olduğunu anlayabilir mi?', 'faq.a1': 'Bakarak ya da yaygın tespit araçlarıyla hayır: değişiklikler çok küçük, dağınık ve anahtara bağlı; görselin histogramları doğal kalır. Çok sayıda görseli orijinalleriyle karşılaştıran bir uzman istatistiksel iz bulabilir — bu yüzden onu tespit edilemez değil, ketum say. Stüdyodaki röntgen yalnızca orijinal elinde olduğu için çalışır — bu yüzden başka hiçbir yerde paylaşılmamış kendi fotoğraflarını kullan.',
  'faq.q2': 'Parolayı unutursam ne olur?', 'faq.a2': 'Mesaj gider. Hesap yok, sunucu yok, kurtarma yok — amaç da bu.',
  'faq.q3': 'Fotoğrafım bir yere yükleniyor mu?', 'faq.a3': 'Hayır. Anahtar türetme, şifreleme ve görüntü işleme cihazında bir Web Worker içinde çalışır. Sayfa yüklendikten sonra çevrimdışı bile kullanabilirsin.',
  'faq.q4': 'Signal’ın ya da WhatsApp’ın şifrelemesinin yerini tutar mı?', 'faq.a4': 'Hayır. Kullandığın kanalın üstüne gizli, parolayla korunan bir katman ekler. Parolayı öğrenen herkes mesajı okuyabilir.',
  'foot.src': 'kaynak kod ve biçim tanımı',
  // dynamic
  'pass.weak': 'Zayıf — biraz daha uzun', 'pass.ok': 'İdare eder — bir kelime daha ekle', 'pass.strong': 'Güçlü',
  's.key': 'Parolandan anahtar türetiliyor', 's.encrypt': 'Mesaj şifreleniyor', 's.embed': 'Bitler piksellere yayılıyor',
  's.verify': 'Geri okunarak doğrulanıyor', 's.decode': 'Bitler toplanıp çözülüyor',
  'r.verified': 'Doğrulandı', 'r.unverified': 'Doğrulanamadı', 'r.download': 'İndir', 'r.share': 'Paylaş',
  'r.hidden': 'mesajlı', 'r.orig': 'orijinal', 'r.compare': 'Karşılaştır', 'r.xray': 'Röntgen', 'r.fit': 'sığdır',
  'r.found': 'Mesaj açıldı', 'r.none': 'Mesaj bulunamadı', 'r.copy': 'Kopyala', 'r.copied': 'Kopyalandı ✓',
  'r.noneHelp': 'Ya bu fotoğrafta mesaj yok ya da parola yanlış. Ağır kırpma ya da çok küçültme de okumayı engelleyebilir.',
  'r.xrayNote': 'Röntgen, fotoğrafın gözle görülmeyen ince dokusunu açığa çıkarır — anahtarı olmayan birinin bulabileceği en fazla şey budur. İki tarafı karşılaştır: mesaj eklenen fotoğraf, orijinalinden ayırt edilemiyor.',
  'lens.1': 'kuzey kapısı · 19:00', 'lens.2': 'mavi kitabı getir',
  'fact.3n': '0 bayt', 'aria.nav': 'Ana menü', 'aria.lang': 'Dil', 'aria.facts': 'Öne çıkanlar',
  'aria.lens': 'Etkileşimli demo: gizli mesajı görmek için görselin üzerinde gezin', 'aria.mode': 'Mod',
  'aria.fmt': 'Çıktı biçimi', 'aria.checks': 'Dayanıklılık sonuçları',
};
const EN = {};
document.querySelectorAll('[data-i18n]').forEach((el) => { EN[el.dataset.i18n] = el.innerHTML; });
document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { EN[el.dataset.i18nPlaceholder] = el.placeholder; });
document.querySelectorAll('[data-i18n-aria]').forEach((el) => { EN[el.dataset.i18nAria] = el.getAttribute('aria-label'); });
Object.assign(EN, {
  'pass.weak': 'Weak — make it longer', 'pass.ok': 'Okay — add another word', 'pass.strong': 'Strong',
  's.key': 'Deriving a key from your passphrase', 's.encrypt': 'Encrypting the message', 's.embed': 'Spreading bits into the pixels',
  's.verify': 'Reading it back to verify', 's.decode': 'Collecting and decoding bits',
  'r.verified': 'Verified', 'r.unverified': 'Not verified', 'r.download': 'Download', 'r.share': 'Share',
  'r.hidden': 'hidden', 'r.orig': 'original', 'r.compare': 'Compare', 'r.xray': 'X-ray', 'r.fit': 'fit',
  'r.found': 'Message unsealed', 'r.none': 'No message found', 'r.copy': 'Copy', 'r.copied': 'Copied ✓',
  'r.noneHelp': 'Either there is no message in this photo or the passphrase is wrong. Heavy cropping or shrinking can also prevent reading.',
  'r.xrayNote': 'X-ray reveals the fine grain of a photo that the eye can’t see — the most anyone without the key could find. Compare both sides: the photo with a message is indistinguishable from the original.',
  'lens.1': 'north gate · 19:00', 'lens.2': 'bring the blue book',
});

let lang = localStorage.getItem('hp-lang') || ((navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en');
const t = (k) => (lang === 'tr' ? TR[k] : EN[k]) ?? EN[k] ?? k;
let lens = null;

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  document.querySelectorAll('#lang [data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  document.title = lang === 'tr' ? 'Hushpixel — fotoğraflara gizlenmiş şifreli mesajlar' : 'Hushpixel — encrypted messages hidden in photos';
  updateMeter(); updateCounter();
  lens?.refresh();
}
document.querySelectorAll('#lang [data-lang]').forEach((b) => b.addEventListener('click', () => {
  lang = b.dataset.lang; localStorage.setItem('hp-lang', lang); applyLang();
}));

// ---------- tabs ----------

const tabs = [$('tab-hide'), $('tab-reveal')];
function selectTab(tab) {
  tabs.forEach((x) => { x.setAttribute('aria-selected', String(x === tab)); x.tabIndex = x === tab ? 0 : -1; });
  $('panel-hide').hidden = tab.id !== 'tab-hide';
  $('panel-reveal').hidden = tab.id !== 'tab-reveal';
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = tabs[(i + 1) % 2]; selectTab(n); n.focus(); }
  });
});

// ---------- files ----------

const state = { hide: null, reveal: null };
const urls = { hide: null, reveal: null };
const activePanel = () => ($('panel-hide').hidden ? 'reveal' : 'hide');

function stageSkeleton(which) {
  return `<div class="preview"><img src="${urls[which]}" alt=""></div><div class="scan" aria-hidden="true"></div>
    <ol class="steps" id="${which}Steps"></ol>`;
}

function setFile(which, file) {
  if (!file || !file.type.startsWith('image/')) return;
  state[which] = file;
  if (urls[which]) URL.revokeObjectURL(urls[which]);
  urls[which] = URL.createObjectURL(file);
  const drop = $(which + 'Drop');
  drop.classList.add('filled');
  drop.querySelector('.drop-icon').innerHTML = `<img src="${urls[which]}" alt="">`;
  drop.querySelector('.drop-icon').style.cssText = 'width:auto;height:auto;background:none';
  drop.querySelector('.drop-text b').textContent = file.name || 'image';
  drop.querySelector('.drop-text small').textContent = `${(file.size / 1048576).toFixed(2)} MB`;
  const stage = $(which + 'Stage');
  stage.classList.remove('working');
  stage.innerHTML = stageSkeleton(which);
  validate();
}

for (const which of ['hide', 'reveal']) {
  const drop = $(which + 'Drop'), input = $(which + 'File');
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => setFile(which, input.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); setFile(which, e.dataTransfer.files[0]); });
}
document.addEventListener('paste', (e) => {
  const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
  if (f) setFile(activePanel(), f);
});

// ---------- passphrase & message ----------

document.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
  const i = $(b.dataset.toggle);
  i.type = i.type === 'password' ? 'text' : 'password';
  i.classList.toggle('mono', i.type === 'text');
  b.setAttribute('aria-pressed', String(i.type === 'text'));
}));

const WORDS = ('amber anchor apple arrow atlas autumn badge bamboo banner basil beacon berry birch bison blade bloom bolt '
  + 'breeze brick bridge brook cabin cactus camel candle canyon carbon cedar chalk cherry cinder citrus clover cobalt comet '
  + 'coral cosmos cotton crane crater crystal cypress dawn delta denim desert dolphin dove dune ember falcon fern fig fjord '
  + 'flint forest fossil fox frost galaxy garnet geyser ginger glacier granite gravel harbor hazel heron honey horizon iris '
  + 'island ivory jade jasmine jungle juniper kayak kelp kettle kiwi lagoon lantern lava lemon lily linen lotus lunar maple '
  + 'marble meadow mesa meteor mint mirror monsoon moss nectar nebula nickel oasis ocean olive onyx opal orbit orchid otter '
  + 'paper pebble pepper pine planet plum polar poppy prairie prism quartz quill raven reef ridge river robin saffron sage '
  + 'salmon sapphire satin sequoia shadow silver sparrow spruce stone storm summit tango thistle thunder tiger timber topaz '
  + 'tulip tundra velvet violet walnut willow winter yarrow zephyr zinc').split(' ');

$('genPass').addEventListener('click', () => {
  const r = new Uint32Array(5); crypto.getRandomValues(r);
  const target = Array.from(r, (v) => WORDS[v % WORDS.length]).join('-');
  const input = $('hidePass');
  input.type = 'text'; input.classList.add('mono');
  document.querySelector('[data-toggle="hidePass"]').setAttribute('aria-pressed', 'true');
  if (reduced) { input.value = target; updateMeter(); validate(); return; }
  let i = 0;
  const glyphs = 'abcdefghijklmnopqrstuvwxyz-';
  const step = () => {
    i += 2;
    input.value = target.slice(0, i) + Array.from(target.slice(i), () => glyphs[Math.random() * glyphs.length | 0]).join('');
    updateMeter();
    if (i < target.length) requestAnimationFrame(step); else { input.value = target; updateMeter(); validate(); }
  };
  step();
});

function strength(p) {
  if (!p) return 0;
  let pool = 0;
  if (/[a-zğüşıöç]/.test(p)) pool += 26;
  if (/[A-ZĞÜŞİÖÇ]/.test(p)) pool += 26;
  if (/\d/.test(p)) pool += 10;
  if (/[^\wğüşıöçĞÜŞİÖÇ]/.test(p)) pool += 20;
  const words = p.split(/[\s\-_.]+/).filter((w) => w.length >= 3).length;
  return Math.max(p.length * Math.log2(Math.max(pool, 2)) * 0.6, words >= 4 ? words * 11 : 0);
}
function updateMeter() {
  const p = $('hidePass').value, bits = strength(p);
  $('meterBar').style.width = `${Math.min(100, (bits / 70) * 100)}%`;
  $('meterBar').style.background = bits >= 55 ? 'var(--accent)' : bits >= 35 ? 'var(--warn)' : 'var(--err)';
  $('meterText').textContent = !p ? t('pass.tip') : bits >= 55 ? t('pass.strong') : bits >= 35 ? t('pass.ok') : t('pass.weak');
}
function updateCounter() {
  const n = messageBytes($('hideMsg').value);
  $('counter').textContent = `${n} / ${MAX_MESSAGE}`;
  $('counter').classList.toggle('over', n > MAX_MESSAGE);
  const ring = $('ringFg');
  ring.style.strokeDashoffset = String(97.4 * (1 - Math.min(1, n / MAX_MESSAGE)));
  ring.style.stroke = n > MAX_MESSAGE ? 'var(--err)' : n > MAX_MESSAGE * 0.85 ? 'var(--warn)' : 'var(--accent)';
}
function validate() {
  const n = messageBytes($('hideMsg').value);
  $('hideBtn').disabled = !(state.hide && $('hidePass').value && n > 0 && n <= MAX_MESSAGE);
  $('revealBtn').disabled = !(state.reveal && $('revealPass').value);
}
$('hidePass').addEventListener('input', () => { updateMeter(); validate(); });
$('hideMsg').addEventListener('input', () => { updateCounter(); validate(); });
$('revealPass').addEventListener('input', validate);

// ---------- worker & progress ----------

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
function run(job, onProgress) {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.progress) return onProgress(data.progress, data.value);
      return data.ok ? resolve(data) : reject(new Error(data.error));
    };
    worker.onerror = (e) => reject(new Error(e.message));
    worker.postMessage(job);
  });
}

function stepper(list, keys) {
  list.innerHTML = keys.map((k) => `<li data-k="${k}">${t('s.' + k)}<span class="pct"></span></li>`).join('');
  return (stage, value) => {
    let hit = false;
    list.querySelectorAll('li').forEach((li) => {
      if (li.dataset.k === stage) { li.className = 'active'; hit = true; if (value) li.querySelector('.pct').textContent = `${Math.round(value * 100)}%`; }
      else if (!hit) { li.className = 'done'; li.querySelector('.pct').textContent = ''; }
    });
  };
}

function busy(btn, on) {
  btn.disabled = on;
  btn.setAttribute('aria-busy', String(on));
  if (!on) validate();
}

// ---------- hide ----------

$('hideForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('hideBtn'), stage = $('hideStage');
  $('hideErr').textContent = '';
  if (!stage.querySelector('.preview')) stage.innerHTML = stageSkeleton('hide');
  stage.classList.add('working');
  const onProgress = stepper($('hideSteps'), ['key', 'encrypt', 'embed', 'verify']);
  busy(btn, true);
  const format = document.querySelector('input[name=fmt]:checked').value;
  try {
    const r = await run({ op: 'embed', file: state.hide, passphrase: $('hidePass').value, message: $('hideMsg').value, format }, onProgress);
    stage.classList.remove('working');
    showHideResult(r, format);
  } catch (err) {
    stage.classList.remove('working');
    $('hideErr').textContent = err.message;
  }
  busy(btn, false);
});

let outUrl = null, outFormat = 'jpeg';
function showHideResult(r, format) {
  outFormat = format;
  if (outUrl) URL.revokeObjectURL(outUrl);
  outUrl = URL.createObjectURL(r.blob);
  const base = (state.hide.name || 'photo').replace(/\.[^.]+$/, '');
  const fname = `${base}-hushpixel.${format === 'png' ? 'png' : 'jpg'}`;
  const file = new File([r.blob], fname, { type: r.blob.type });
  const canShare = !!navigator.canShare?.({ files: [file] });
  const n = messageBytes($('hideMsg').value);
  $('hideStage').innerHTML = `
    <div class="result">
      <div class="toolbar">
        <span class="chip ${r.verified ? 'good' : 'bad'}">${r.verified ? '✓ ' + t('r.verified') : '⚠ ' + t('r.unverified')}</span>
        <span class="chip">PSNR <b>${r.psnr.toFixed(1)} dB</b></span>
        <span class="chip"><b>${n}/${MAX_MESSAGE}</b> B</span>
        <span class="chip"><b>${r.width}×${r.height}</b> · ${(r.blob.size / 1024).toFixed(0)} KB</span>
        <span class="spacer"></span>
        ${canShare ? `<button class="act" id="shareBtn" type="button">${t('r.share')}</button>` : ''}
        <a class="act solid" href="${outUrl}" download="${esc(fname)}">↓ ${t('r.download')}</a>
      </div>
      <div class="viewer">
        <div class="compare" id="compare" tabindex="0" role="slider" aria-label="${t('r.compare')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50">
          <img class="base-img" id="cmpBase" src="${urls.hide}" alt="${t('r.orig')}">
          <canvas class="xray-base" id="xrayBase"></canvas>
          <div class="layer" id="cmpTop"><img class="out-img" src="${outUrl}" alt="${t('r.hidden')}"><canvas class="xray" id="xray"></canvas></div>
          <div class="handle" id="cmpHandle"></div>
          <span class="tag l">${t('r.orig')}</span><span class="tag r" id="tagR">${t('r.hidden')}</span>
        </div>
      </div>
      <div class="viewbar">
        <button type="button" data-v="cmp" aria-pressed="true">${t('r.compare')}</button>
        <button type="button" class="xbtn" data-v="xray" aria-pressed="false">${t('r.xray')}</button>
        <span class="sep" aria-hidden="true"></span>
        ${[0, 1, 2, 4].map((z) => `<button type="button" data-z="${z}" aria-pressed="${z === 0}">${z ? z + '×' : t('r.fit')}</button>`).join('')}
        <span class="hint grow" id="xrayNote" hidden></span>
      </div>
    </div>`;
  if (canShare) $('shareBtn').addEventListener('click', () => navigator.share({ files: [file] }).catch(() => {}));
  setupCompare();
}

function setupCompare() {
  const cmp = $('compare'), top = $('cmpTop'), handle = $('cmpHandle'), base = $('cmpBase');
  let pos = 50, xrayReady = false, dragging = false;
  const apply = () => {
    top.style.clipPath = `inset(0 0 0 ${pos}%)`;
    handle.style.left = `calc(${pos}% - 1px)`;
    cmp.setAttribute('aria-valuenow', String(Math.round(pos)));
    cmp.querySelector('.tag.l').style.opacity = pos < 14 ? 0 : 1;
    cmp.querySelector('.tag.r').style.opacity = pos > 86 ? 0 : 1;
  };
  const move = (e) => {
    const r = cmp.getBoundingClientRect();
    pos = Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)); apply();
  };
  const stop = () => { dragging = false; };
  cmp.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging = true;
    cmp.setPointerCapture?.(e.pointerId);
    move(e);
  });
  cmp.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return stop();
    move(e);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) cmp.addEventListener(ev, stop);
  cmp.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0;
    if (!d) return;
    e.preventDefault(); pos = Math.min(100, Math.max(0, pos + d)); apply();
  });
  document.querySelectorAll('.viewbar [data-v]').forEach((b) => b.addEventListener('click', async () => {
    document.querySelectorAll('.viewbar [data-v]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const x = b.dataset.v === 'xray';
    if (x && !xrayReady) { await buildXray(); xrayReady = true; }
    cmp.classList.toggle('x', x);
    $('tagR').textContent = t(x ? 'r.xray' : 'r.hidden');
    $('xrayNote').hidden = !x;
    $('xrayNote').textContent = x ? t('r.xrayNote') : '';
  }));
  document.querySelectorAll('.viewbar [data-z]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.viewbar [data-z]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const z = +b.dataset.z;
    cmp.classList.toggle('px', z >= 2);
    cmp.style.width = z ? `${(base.naturalWidth * z) / devicePixelRatio}px` : '100%';
  }));
  apply();
}

async function loadImage(src) {
  const img = new Image(); img.src = src; await img.decode(); return img;
}
async function reencode(img) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext('2d').drawImage(img, 0, 0);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.95));
  return URL.createObjectURL(blob);
}
async function buildXray() {
  const [orig, b] = await Promise.all([loadImage(urls.hide), loadImage(outUrl)]);
  const a = outFormat === 'png' ? orig : await loadImage(await reencode(orig));
  const w = Math.min(a.naturalWidth, 1600), h = Math.round(a.naturalHeight * (w / a.naturalWidth));
  const analyse = (img) => {
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, y = new Float32Array(w * h), r = new Float32Array(w * h);
    for (let p = 0, i = 0; p < y.length; p++, i += 4) y[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const sy = yy + dy, sx = xx + dx;
        if (sy >= 0 && sy < h && sx >= 0 && sx < w) { s += y[sy * w + sx]; n++; }
      }
      r[yy * w + xx] = Math.abs(y[yy * w + xx] - s / n);
    }
    return { y, r };
  };
  const A = analyse(a), B = analyse(b);
  const ref = A.r.slice().sort()[Math.floor(A.r.length * 0.995)] || 1;
  const gain = Math.min(40, Math.max(4, 255 / ref));
  const paint = ({ y, r }, canvas) => {
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d'), out = g.createImageData(w, h);
    for (let p = 0, i = 0; p < y.length; p++, i += 4) {
      const k = Math.min(1, (r[p] * gain) / 255) ** 0.8, bg = y[p] * 0.18;
      out.data[i] = bg + (198 - bg) * k; out.data[i + 1] = bg + (244 - bg) * k; out.data[i + 2] = bg + (50 - bg) * k; out.data[i + 3] = 255;
    }
    g.putImageData(out, 0, 0);
  };
  paint(A, $('xrayBase'));
  paint(B, $('xray'));
}

// ---------- reveal ----------

$('revealForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('revealBtn'), stage = $('revealStage');
  $('revealErr').textContent = '';
  if (!stage.querySelector('.preview')) stage.innerHTML = stageSkeleton('reveal');
  stage.classList.add('working');
  const onProgress = stepper($('revealSteps'), ['key', 'decode']);
  busy(btn, true);
  try {
    const r = await run({ op: 'extract', file: state.reveal, passphrase: $('revealPass').value }, onProgress);
    stage.classList.remove('working');
    if (r.message === null) {
      stage.innerHTML = `<div class="unsealed"><div class="toolbar"><span class="chip bad">✕ ${t('r.none')}</span></div>
        <p class="hint">${t('r.noneHelp')}</p><div class="thumb" style="background-image:url('${urls.reveal}')"></div></div>`;
    } else {
      stage.innerHTML = `<div class="unsealed"><div class="toolbar"><span class="chip good">✓ ${t('r.found')}</span>
        <span class="chip"><b>${r.width}×${r.height}</b></span><span class="spacer"></span>
        <button class="act" id="copyBtn" type="button">${t('r.copy')}</button></div>
        <div class="letter" id="letter"></div>
        <div class="thumb" style="background-image:url('${urls.reveal}')"></div></div>`;
      decrypt($('letter'), r.message);
      $('copyBtn').addEventListener('click', async () => {
        await navigator.clipboard.writeText(r.message);
        $('copyBtn').textContent = t('r.copied');
      });
    }
  } catch (err) {
    stage.classList.remove('working');
    $('revealErr').textContent = err.message;
  }
  busy(btn, false);
});

function decrypt(el, text) {
  const chars = [...text];
  if (reduced) { el.textContent = text; return; }
  const glyphs = '01░▒▓<>/\\{}[]#*+=';
  const total = Math.min(1400, 400 + chars.length * 12);
  const t0 = performance.now();
  const frame = (now) => {
    const k = Math.min(1, (now - t0) / total);
    const shown = Math.floor(k * chars.length);
    el.innerHTML = esc(chars.slice(0, shown).join('')) + chars.slice(shown).map((c) =>
      (c === ' ' || c === '\n') ? c : `<span class="glyph">${esc(glyphs[Math.random() * glyphs.length | 0])}</span>`).join('');
    if (k < 1) requestAnimationFrame(frame); else el.textContent = text;
  };
  requestAnimationFrame(frame);
}

// ---------- page ----------

const io = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { threshold: 0.15 });
document.querySelectorAll('.reveal-on-scroll').forEach((el) => io.observe(el));

lens = initLens($('lensCanvas'), () => [t('lens.1'), t('lens.2')]);
applyLang();
validate();
