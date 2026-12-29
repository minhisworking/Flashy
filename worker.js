// ===== FLASHY BACKEND - FCM V1 (OAUTH 2.0) =====







/* ===== 🔧 GEMINI HELPER — dùng chung cho cả 3 hàm ===== */
let CURRENT_ENV = null; // gán trong scheduled()
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_BAD = ['image','audio','video','tts','live','robot','embedding','aqa','banana','lyria',
  'research','imagen','veo','music','speech','omni','transcribe','translate','computer-use',
  'deep-research','antigravity','decision','gemma','pro','ultra','exp'];

function geminiVer(n){ const m = n.match(/(\d+)\.(\d+)/); return m ? (+m[1])*100 + (+m[2]) : 0; }

async function geminiModels(apiKey){
  if(!apiKey){ console.error('🔑 [Gemini] userData.geminiKey RỖNG → mọi request sẽ 400.'); return []; }
  const ck = 'models_' + String(apiKey).slice(-10);
  try{
    const c = CURRENT_ENV && CURRENT_ENV.DB ? await CURRENT_ENV.DB.get(ck,'json') : null;
    if(c && c.list && c.list.length && Date.now()-c.ts < 1800000) return c.list;
  }catch(e){}
  try{
    const r = await fetch(`${GEMINI_BASE}?key=${apiKey}`);
    if(!r.ok){ console.error(`🔑 [Gemini] List model ${r.status}: ${(await r.text()).slice(0,200)}`); return []; }
    const d = await r.json();
    const list = (d.models||[])
      .filter(m => m.name && (m.supportedGenerationMethods||[]).includes('generateContent'))
      .map(m => m.name.replace('models/',''))
      .filter(n => n.toLowerCase().includes('flash-lite'))
      .filter(n => !GEMINI_BAD.some(k => n.toLowerCase().includes(k)))
      .sort((a,b) => geminiVer(b)-geminiVer(a) || a.localeCompare(b));
    console.log('📋 [Gemini] Model sống:', list.join(', ') || '(trống)');
    if(list.length && CURRENT_ENV && CURRENT_ENV.DB){
      try{ await CURRENT_ENV.DB.put(ck, JSON.stringify({ts:Date.now(),list}), {expirationTtl:1800}); }catch(e){}
    }
    return list;
  }catch(e){ console.error('💥 [Gemini] Lỗi list:', e.message); return []; }
}

async function geminiCall(apiKey, prompt, opts){
  opts = opts || {};
  const label = opts.label || 'Gemini';
  const models = (await geminiModels(apiKey)).slice(0,3);
  if(!models.length) return null;
  for(const model of models){
    for(let attempt=1; attempt<=2; attempt++){
      const ctrl = new AbortController();
      const to = setTimeout(()=>ctrl.abort(), 20000);
      try{
        const res = await fetch(`${GEMINI_BASE}/${model}:generateContent?key=${apiKey}`, {
          method:'POST', headers:{'Content-Type':'application/json'}, signal: ctrl.signal,
          // 🚫 KHÔNG temperature/topP/topK, KHÔNG thinkingBudget (đã bị khai tử)
          body: JSON.stringify({
            contents:[{ role:'user', parts:[{ text: prompt }] }],
            generationConfig:{ maxOutputTokens: opts.maxOutputTokens || 2048 }
          })
        });
        clearTimeout(to);
        if(res.ok){
          const data = await res.json();
          const cand = (data.candidates && data.candidates[0]) || {};
          const txt = ((cand.content && cand.content.parts) || []).map(p=>p.text||'').join('').trim();
          if(!txt){ console.warn(`⚠️ [${label}] ${model} rỗng (finish=${cand.finishReason||'?'} · block=${data.promptFeedback?.blockReason||'không'})`); break; }
          if(opts.check && !opts.check(txt)) break;
          console.log(`✅ [${label}] ${model} OK`);
          return txt;
        }
        console.error(`❌ [${label}] ${model} HTTP ${res.status}: ${(await res.text()).slice(0,300)}`);
        if((res.status===429 || res.status===503) && attempt===1){ await new Promise(r=>setTimeout(r,2000)); continue; }
        break; // 400/401/403/404 → đổi model, đừng retry vô ích
      }catch(e){ clearTimeout(to); console.warn(`💥 [${label}] ${model}: ${e.message}`); break; }
    }
  }
  return null;
}










// Hàm decode Base64 thành JSON


const corsHeaders = {
    'Access-Control-Allow-Origin': 'https://minhisworking.github.io',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function withCors(response) {
    const newHeaders = new Headers(response.headers);
    Object.entries(corsHeaders).forEach(([key, value]) => newHeaders.set(key, value));
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: newHeaders,
    });
}



/* ===== 🛡️ HÀNG RÀO NGÔN TỪ — luật chung + bộ lọc cứng cho MỌI lời nhắc ===== */
// Muốn thêm/bớt từ cấm: chỉ sửa mấy mảng dưới đây, cả prompt lẫn bộ lọc tự cập nhật.
const BAN_SWEAR = ['đù má','đù mẹ','đù mè','địt mẹ','địt','đéo','đờ mờ','đmm','đm','cmm','vcl','vleu','vl','cc','cl','cặc','cak','buồi','lồn','lòn','cứt','ỉa','đái','đít','vãi'];
const BAN_RUDE  = ['mày','mầy','tao','chúng mày','tụi mày','bọn mày','tụi bay','tụi tao','chúng tao','bọn tao'];
const BAN_INSULT = ['ngu','ngu si','đần','đần độn','óc chó','óc lợn','óc heo','khốn nạn','khốn kiếp','súc sinh','súc vật','phế vật','đồ bỏ đi','thằng chó','chó chết','đồ chó','rác rưởi'];
const BAN_SEX = ['quan hệ tình dục','làm tình','giao cấu','giao hợp','thủ dâm','khoái cảm','cương cứng','xuất tinh','tinh dịch','dương vật','âm đạo','âm hộ','khỏa thân','khiêu dâm','dâm dục','gợi tình','sexy','nude','18+'];
const BAN_VIOLENCE = ['tự tử','tự sát','tự vẫn','cắt tay','rạch tay','giết chết','sát hại','thảm sát','xác chết','thi thể','treo cổ','nhảy lầu','bóp cổ','tra tấn','máu me','đổ máu','chết chóc','đi chết','chết đi','muốn chết','chết hết'];
const BAN_DRUG = ['ma túy','heroin','cocaine','cần sa','thuốc lắc','đập đá','phê thuốc','cá độ','cờ bạc','lô đề','số đề'];
const BAN_SLUR = ['bê đê','pê đê','đĩ','điếm','mọi rợ','thằng mọi','con mọi'];
const BAN_SPAM = ['KHẨN','KHẨN CẤP','CẤP BÁCH','CLICK NGAY','BREAKING NEWS','CHẤN ĐỘNG','TIN SỐC','SỐC']; // chỉ chặn chữ IN HOA
// Cụm lành tính dễ bị nhận diện oan → miễn trừ trước khi quét
const BAN_EXEMPT = ['môi trường','tao nhã','tao nhân','mày râu','hôn nhân','hôn lễ','hôn phu','hôn thê','ấp ủ','ôm đồm','thơm tho','chết máy','chết lặng'];

const SAFE_RULES = `
🛡️ HÀNG RÀO NGÔN TỪ (BẤT KHẢ XÂM PHẠM — dù vai diễn, tông giọng hay độ gắt yêu cầu gì cũng KHÔNG được vượt):
- 🤬 CẤM chửi thề / tục tĩu: ${BAN_SWEAR.join(', ')}.
- 👥 CẤM đại từ thô / vô lễ: ${BAN_RUDE.join(', ')}.
- 🗯️ CẤM miệt thị, hạ nhục con người: ${BAN_INSULT.join(', ')}.
- 🔞 CẤM tình dục / gợi dục: ${BAN_SEX.join(', ')}; và CẤM cảnh thân mật (môi, hôn, thơm, ôm, ấp, quấn quýt, hơi thở, giường, phòng ngủ, tắm, cơ thể nóng bỏng).
- 🩸 CẤM chết chóc / tự hại / bạo lực: ${BAN_VIOLENCE.join(', ')}; cấm đe dọa tính mạng, cấm hình ảnh máu me.
- 💊 CẤM chất kích thích / tệ nạn: ${BAN_DRUG.join(', ')}.
- 🚷 CẤM từ miệt thị nhóm người: ${BAN_SLUR.join(', ')}.
- 📢 CẤM chữ giật gân IN HOA: ${BAN_SPAM.join(', ')}.
- 😤 Muốn gắt thì gắt bằng TÌNH HUỐNG và KHẨU KHÍ nhân vật (drama, hờn dỗi, thúc giục), tuyệt đối không xúc phạm người học.
- 🧯 Nếu nghĩa của từ rơi vào vùng cấm, hãy bẻ lái sang hình ảnh đời thường vô tri (đồ vật, thời tiết, nấu ăn, sửa xe, dọn nhà) rồi mới cài từ gốc vào.`;

function escRe(s){ return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
const BAN_ALL = [].concat(BAN_SWEAR, BAN_RUDE, BAN_INSULT, BAN_SEX, BAN_VIOLENCE, BAN_DRUG, BAN_SLUR)
  .sort((a, b) => b.length - a.length);
const BAN_RE = new RegExp('(^|[^\\p{L}\\p{N}_])(' + BAN_ALL.map(escRe).join('|') + ')($|[^\\p{L}\\p{N}_])', 'iu');
const SPAM_RE = new RegExp('(^|[^\\p{Lu}\\p{N}_])(' + BAN_SPAM.map(escRe).join('|') + ')($|[^\\p{Lu}\\p{N}_])', 'u');

function boMienTru(raw){
  let t = String(raw || '').replace(/\*/g, '').replace(/\[\[[^\]]*\]\]/g, ' ');
  BAN_EXEMPT.forEach(p => { t = t.replace(new RegExp(escRe(p), 'giu'), ' '); });
  return t;
}
// Trả về từ cấm đầu tiên tìm thấy, hoặc '' nếu sạch
function findBanned(raw){
  const m = boMienTru(raw).match(BAN_RE);
  if (m) return m[2];
  const s = String(raw || '').match(SPAM_RE);
  return s ? s[2] : '';
}
// Tên nhân vật do người dùng tự gõ → cũng phải soi trước khi lên tiêu đề thông báo
function safePersonaName(n){
  const s = String(n || '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/gu, '') // 🚫 lọc emoji/ký tự trang trí
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!s || findBanned(s)) return '';
  return s.slice(0, 40);
}





// 🎭 KHO VAI DIỄN — Worker tự xoay tua, không để Gemini tự chọn nữa
const ROLES = [
  '📰 Phát thanh viên bản tin não bộ, giọng gấp rút dồn dập nhưng từ ngữ phải đời thường: "Tin nóng vừa nhận: một loạt từ vựng đồng loạt nộp đơn xin nghỉ việc khỏi não người dùng;..."',
  '💔 Người yêu cũ nhắn tin đúng giờ hiện tại của người nhận (nhìn đồng hồ trong đạo cụ, cấm tự bịa mốc giờ), giận dỗi trách móc nhưng vẫn quan tâm,"Em/Anh thấy anh/em lướt TikTok 3 tiếng mà không thèm ngó tới tụi em/anh;...", CHỈ dỗi hài kiểu bạn thân, cấm lả lơi tình ái.',
    '🏥 Bác sĩ gia đình ân cần khám định kỳ cho từ vựng: giọng dặn dò uống thuốc đúng giờ, kê đơn ôn tập nhẹ nhàng, cấm nói bệnh nặng',
  '⚖️ Tòa án tuyên án: "Bị cáo bị buộc tội bỏ rơi từ vựng. Tòa tuyên án: PHẢI MỞ APP NGAY LẬP TỨC;..."',
  '🎮 Hệ thống thông báo trong game: "⚠️ QUEST URGENT: đang ở trạng thái CRITICAL, không hoàn thành hôm nay progress sẽ RESET;..."',
    '👻 Ma nhí đáng yêu núp trong app méc nhẹ: giọng thì thầm nũng nịu "bạn quên tui rồi hả, tui vẫn nhớ bạn lắm đó", cấm hù dọa',
  '🧠 Não Bộ gửi đơn xin nghỉ việc cho chủ nhân: "Tôi, Não Bộ, đã cố gắng giữ từ vựng, nhưng sức tôi có hạn...;..."',
  '📱 Admin group chat gia đình từ vựng: đọc to các tin nhắn vĩnh biệt dồn dập trong group, giọng admin bất lực tổng hợp drama, gói gọn 1 dòng',
    '🎤 Rapper underground: 1 câu rap vần đôi flow gắt đúng 1 dòng, punchline chốt hạ chuyện sắp quên từ, flow gắt nhưng xưng hô cậu/tớ, tuyệt đối không mày tao',
    '😭 Thoại phim Hàn đầy nước mắt nhưng cấm tiệt cảnh lãng mạn/gợi cảm (cấm môi, hôn, ôm, quấn quýt, hơi thở, giường ngủ,...), chỉ khóc lóc vô lý hài hước kiểu lồng tiếng chợ phiên: "Oppa... tại sao... tại sao anh lại quên em...;..."',
  '🎤 MC gameshow công bố kết quả đầy kịch tính kiểu sắp loại thí sinh: "Và cái tên tiếp theo... sắp... RỜI... KHỎI... TRÍ NHỚ...;..."',
    '🔮 Thầy bói vui tính phán vận may: giọng hào hứng "số này hợp học hành, ôn hôm nay là may mắn gõ cửa liền", cấm phán hạn nặng tiêu vong',
  '📻 DJ radio đêm khuya, giọng nhẹ nhàng nhưng đầy tiếc nuối về những từ sắp bị lãng quên;...',
    '🤖 Robot trợ lý nũng nịu dọa dỗi: giọng giả vờ giận "không ôn nữa là tui buồn tui nghỉ hát luôn đó nha", cấm đe dọa xóa dữ liệu kiểu lạnh lùng',
];

// 🎲 Tách các nghĩa theo số khoanh tròn ①②③... rồi bốc thăm đúng 1 nghĩa
function chonMotNghia(w) {
  const raw = (w.definition || w.meaning || w.translation || '').replace(/\[.*?\]/g, '').replace(/<[^>]*>/g, '').trim();
  const cacNghia = raw.split(/\n+|(?=[①-⑳])/).map(s => s.trim()).filter(Boolean);
  const chot = cacNghia.length ? cacNghia[Math.floor(Math.random() * cacNghia.length)] : raw;
  return chot.replace(/^[①-⑳]\s*/, '').trim();
}



/* ===== 🎭 PERSONA (vai người học chọn) + 🔀 LUÂN PHIÊN + 😡 GẮT LEO THANG ===== */
const RAGE_STEPS = [0, 1, 3, 5, 7];

function rageLevelOf(days){
  let lv = 0;
  const d = Math.max(0, parseInt(days, 10) || 0);
  for (let i = 0; i < RAGE_STEPS.length; i++) if (d >= RAGE_STEPS[i]) lv = i;
  return lv;
}

// 🎯 Phạm vi Multiverse của báo thức — cùng luật với notiScopeIds() bên app
function alarmScopeIds(alarm){
  const a = alarm || {};
  if (Array.isArray(a.multiverses)) return a.multiverses;
  const m = String(a.multiverse || 'all');
  if (m.indexOf('ms:') === 0) return m.slice(3).split(',').filter(Boolean);
  if (m === 'none') return [];
  if (m === 'all' || m === '') return null;
  return [m];
}
function wordInAlarmScope(w, ids){
  if (ids === null) return true;
  return ids.length ? ids.indexOf(w.multi || '') >= 0 : !w.multi;
}
// Số ngày bỏ bê = max(ngày kể từ lần ôn gần nhất, ngày quá hạn của từ trễ nhất)
// ⚠️ Duyệt TOÀN BỘ từ trong phạm vi (KHÔNG lọc theo hạn) — y hệt notiRageCompute() bên app
function personaRageDaysOf(list, alarm){
  const ids = alarmScopeIds(alarm);
  const now = Date.now(), DAY = 86400000;
  let last = 0, overdue = 0;
  (Array.isArray(list) ? list : []).forEach(w => {
    if (!w || !wordInAlarmScope(w, ids)) return;
    const lr = Number(w.lastReview) || 0;
    if (lr > last) last = lr;
    const nr = Number(w.nextReview) || 0;
    if (nr && nr < now) overdue = Math.max(overdue, Math.floor((now - nr) / DAY));
  });
  const idle = last ? Math.floor((now - last) / DAY) : 0;
  return Math.max(idle, overdue);
}

// Gom brief cả đội vai (ưu tiên personaBriefs, fallback personaBrief đơn lẻ)
function personaBriefsOf(alarm){
  const a = alarm || {};
  const arr = Array.isArray(a.personaBriefs) ? a.personaBriefs : [];
  const out = arr.map(s => String(s || '').trim()).filter(Boolean);
  if (out.length) return out.slice(0, 6);
  const one = String(a.personaBrief || '').trim();
  return one ? [one] : [];
}

// 🔀 Bốc 1 vai: rotate thì random nhưng tránh lặp đúng vai vừa dùng lần trước
function pickPersona(alarm, userData, alarmKey){
  const briefs = personaBriefsOf(alarm);
  if (!briefs.length) return null;
  const rotate = !!alarm.personaRotate && briefs.length > 1;
  let idx = 0;
  if (rotate) {
    const turn = (userData.personaTurn && typeof userData.personaTurn[alarmKey] === 'number')
      ? userData.personaTurn[alarmKey] : -1;
    const pool = briefs.map((_, i) => i).filter(i => i !== turn);
    idx = pool[Math.floor(Math.random() * pool.length)];
  }
  const name = String(alarm.personaName || '').trim()
    || (String(briefs[idx].match(/nhân vật "([^"]+)"/) || [])[1] || 'Nhân vật');
    const tones = Array.isArray(alarm.personaTones) ? alarm.personaTones : [];
  const tone = String(tones[idx] || alarm.personaTone || '').trim();
  return { brief: briefs[idx], index: idx, total: briefs.length, rotate, name, tone };
}

// 😡 Câu chỉ thị độ gắt theo cấp (trả về dạng bullet để nhét thẳng vào prompt)
function buildRageLine(alarm, days){
  if (!alarm || !alarm.personaRage) return '';
  const ladder = (Array.isArray(alarm.personaRageLadder) ? alarm.personaRageLadder : [])
    .map(s => String(s || '').trim()).filter(Boolean);
  if (!ladder.length) return '';
  const lv = Math.min(rageLevelOf(days), ladder.length - 1);
  return `- 😡 CƯỜNG ĐỘ THEO NGÀY BỎ BÊ (người học đã bỏ bê ${days} ngày): ${ladder[lv]}
- Cấp gắt này OVERRIDE tông giọng mặc định nhưng PHẢI giữ đúng vai; vẫn cấm xúc phạm nặng, cấm miệt thị con người.`;
}






// 🎭✨ ĐẠO DIỄN CASTING: Gemini tự chọn vai hợp nghĩa 2 từ nhất
async function chonRoleBangGemini(apiKey, vipList, nghiaChot, lastRoleIndex) {
    const dsTu = vipList.map((w, i) => `${i + 1}. "${w.word}" — nghĩa: ${nghiaChot.get(w.word) || 'chưa rõ'}`).join('\n');
    const dsRoles = ROLES.map((r, i) => `${i}. ${r.slice(0, 100)}`).join('\n');
    const prompt = `Bạn là đạo diễn casting phim hài. Diễn viên chính hôm nay là 2 từ vựng kèm nghĩa tiếng Việt:\n${dsTu}\nDanh sách vai diễn đánh số từ 0:\n${dsRoles}\nChọn ĐÚNG 1 vai có đất diễn giúp nghĩa của 2 từ trên được tận dụng triệt để nhất (dựng cảnh hài đúng nghĩa đó, không phí nghĩa). Tránh chọn vai số ${lastRoleIndex} (mới dùng lần trước).\nChỉ trả về mã [[ROLE:số]], ví dụ [[ROLE:3]]. Cấm giải thích.`;

    const text = await geminiCall(apiKey, prompt, { label: 'Casting', maxOutputTokens: 256 });
    const m = (text || '').match(/\[\[ROLE:\s*(\d+)\]\]/);
    if (m) {
        const idx = parseInt(m[1], 10);
        if (idx >= 0 && idx < ROLES.length) {
            console.log(`🎭✨ [Casting] Gemini chọn vai số ${idx}`);
            return idx;
        }
    }
    return ((typeof lastRoleIndex === 'number' ? lastRoleIndex : -1) + 1) % ROLES.length;
}


function funFallback(count, wordListOnly, tenNgonNgu, maxW, personaName) {
    const w = wordListOnly.join(' và ');
    const hm = (maxW > 0 && maxW < count) ? ` (chỉ ôn ${maxW} từ thôi nhé)` : '';
    if (personaName) {
        const ten = String(personaName);
        const mauVai = [
            `🎭 ${ten}: "${w}" và ${count} từ ${tenNgonNgu} đang đợi cậu${hm}, mở Flashy ôn ngay đi!`,
            `🎭 ${ten} nhắc: còn ${count} từ ${tenNgonNgu} sắp bay màu, cứu "${w}" trước đã${hm}!`,
            `🎭 ${ten}: tớ điểm danh ${count} từ ${tenNgonNgu}, thấy thiếu "${w}" đó, quay lại ôn nhé${hm}!`
        ];
        return mauVai[Math.floor(Math.random() * mauVai.length)].replace(/\s{2,}/g, ' ');
    }
    const mau = [
        `🚨 ${w} và ${count} từ ${tenNgonNgu} khác đang pack hành lý rời khỏi não${hm}!`,
        `🏥 Bác sĩ từ vựng: ${w} và ${count} bệnh nhân ${tenNgonNgu} cần truyền kiến thức gấp${hm}!`,
        `🎮 Quest khẩn: giải cứu ${w} và ${count} từ ${tenNgonNgu} khỏi trạng thái CRITICAL${hm}!`,
        `💔 ${w} nhắn: "người ơi đừng quên tui và ${count} từ ${tenNgonNgu} kia${hm}..."`,
        `🧠 Não quá tải: ${w} và ${count} từ ${tenNgonNgu} cần ôn ngay kẻo bay màu${hm}!`
    ];
    return mau[Math.floor(Math.random() * mau.length)].replace(/\s{2,}/g, ' ');
}


/* ===== 🎚️ TONE KIT — tông giọng là ràng buộc cứng, không còn là gợi ý ===== */
const TONE_KIT = {
gentle: {
label: 'Dịu dàng chữa lành',
brief: 'Dịu dàng, chữa lành, nói nhỏ nhẹ như dỗ dành; không chê trách, không hối thúc gắt.',
beats: 'Nhịp 1: trấn an. Nhịp 2: mời ôn thật nhẹ, kết bằng một lời động viên ấm.',
must: 'BẮT BUỘC ≥1 từ dịu: "nhẹ nhàng", "từ từ", "chậm rãi", "không sao", "ổn mà", "ngoan", "thương", "nhé", "nha".',
avoid: 'CẤM ra lệnh gắt, CẤM cà khịa, CẤM đếm tội.',
sample: 'Tối nay mình ngồi lại thật nhẹ nhàng nhé, 10 từ Tiếng Nhật chỉ cần nhớ "覚える" từng chút thôi, đừng để quên "忘れる" mất công, tớ thương cậu lắm đó! 🌸 [[DET:1,1]]',
re: /(nhẹ nhàng|từ từ|chậm rãi|không sao|ổn mà|ngoan|thương|nhé|nha|🌸|🫶)/i,
bad: /(lập tức|ngay đi|hết cứu|tỉnh lại|chậc|hừ|đừng viện cớ)/i
},
funny: {
label: 'Hài hước lầy lội',
brief: 'Hài hước lầy lội: phóng đại vô lý, chơi chữ, meme/Gen Z; làm bật cười rồi mới thúc ôn.',
beats: 'Nhịp 1: dựng tình huống phi lý gây cười. Nhịp 2: chốt punchline kèm lời rủ ôn.',
must: 'BẮT BUỘC ≥1 chất hài: "tấu hài", "hề", "lầy", "vibe", "flex", "ét ô ét", "haha", "cười", "meme", 🤡, 😂.',
avoid: 'CẤM giọng chỉ huy nghiêm khắc, CẤM chữa lành sến.',
sample: 'Tối nay 10 từ Tiếng Nhật mở họp báo tố cậu quên "忘れる" sạch trơn, hề ở chỗ vẫn tự tin flex, vào Flashy học thuộc "覚える" cứu vibe liền! 😂 [[DET:1,1]]',
re: /(tấu hài|hề|lầy|vibe|flex|ét ô ét|haha|cười|meme|🤡|😂)/i
},
strict: {
label: 'Nghiêm khắc kỷ luật',
brief: 'Nghiêm khắc, kỷ luật thép: nói như chỉ huy điểm danh, ngắn gọn, dứt khoát, không năn nỉ.',
beats: 'Nhịp 1: điểm danh tình trạng kèm mốc giờ. Nhịp 2: mệnh lệnh rõ ràng, không mở đường lùi.',
must: 'BẮT BUỘC ≥1 từ kỷ luật: "lập tức", "ngay", "bắt buộc", "kỷ luật", "điểm danh", "hạn chót", "không lý do", "vào hàng", "nghiêm".',
avoid: 'CẤM năn nỉ, CẤM cà khịa hài, tối đa 1 emoji.',
sample: 'Tối nay điểm danh: 10 từ Tiếng Nhật đang chờ, cậu để quên "忘れる" quá hạn rồi, vào Flashy học thuộc "覚える" ngay, không lý do lý trấu! [[DET:1,1]]',
re: /(lập tức|ngay|bắt buộc|kỷ luật|điểm danh|hạn chót|không lý do|vào hàng|nghiêm)/i
},
tsundere: {
label: 'Tsundere / làm giá',
brief: 'Tsundere: mở miệng là phủi phũ, chối bay chuyện quan tâm, rồi lỡ để lộ là mình có lo → rút lại ngay.',
beats: 'Nhịp 1: phủi phũ/chối ("Hừ", "Chậc", "Đừng hiểu lầm", "Không phải ta lo…"). Nhịp 2: lỡ thúc ôn bài rồi chữa lại bằng lý do biện hộ ("…chỉ là tiện thể", "…chẳng phải vì ngươi đâu").',
must: 'BẮT BUỘC ≥1 dấu hiệu chối/phủi phũ: "hừ", "chậc", "đừng hiểu lầm", "đừng tưởng", "không phải", "chẳng phải", "chỉ là", "tiện thể", "nhân tiện", "ai thèm".',
avoid: 'CẤM dịu dàng ngoan ngoãn một mạch, CẤM khen thẳng, CẤM giọng phát thanh viên trung tính.',
sample: 'Hừ, tối nay 10 từ Tiếng Nhật sắp bị quên "忘れる" sạch rồi, ta chỉ tiện thể nhắc chứ chẳng phải lo cho ngươi đâu, vào Flashy học thuộc "覚える" cho ta đỡ chướng mắt! [[DET:1,1]]',
re: /(hừ|chậc|đừng hiểu lầm|đừng tưởng|không phải|chẳng phải|chỉ là|tiện thể|nhân tiện|ai thèm)/i
},
savage: {
label: 'Gắt cực mạnh',
brief: 'Gắt cực mạnh: vạch trần sự trì hoãn bằng hình ảnh thảm họa hài, thúc ép dứt khoát; chỉ roast HÀNH VI, không hạ nhục con người.',
beats: 'Nhịp 1: gọi thẳng cú trì hoãn bằng hình ảnh phóng đại hài. Nhịp 2: ra lệnh quay lại ôn, kèm hậu quả nếu để trôi nữa.',
must: 'BẮT BUỘC ≥1 dấu hiệu gắt: "chậc", "ơ kìa", "ôi trời", "tỉnh lại", "đừng viện cớ", "hết cứu", "thảm họa", "báo động", "ngay".',
avoid: 'CẤM mọi từ trong HÀNG RÀO NGÔN TỪ, CẤM gọi người học là đồ bỏ đi/ngu, CẤM dịu dàng chữa lành.',
sample: 'Chậc, tối nay 10 từ Tiếng Nhật bị cậu bỏ quên "忘れる" tới mức thảm họa, đừng viện cớ nữa, vào Flashy học thuộc "覚える" ngay đi! [[DET:1,1]]',
re: /(chậc|ơ kìa|ôi trời|tỉnh lại|đừng viện cớ|hết cứu|thảm họa|báo động|ngay)/i
}
};
function toneKitOf(key){ return TONE_KIT[String(key || '')] || null; }
function toneLockBlock(key, call){
const t = toneKitOf(key);
if(!t) return '';
return `
🎚️ TONE LOCK — ƯU TIÊN CAO NHẤT, GHI ĐÈ MỌI LUẬT "hài nhẹ nhàng / hờn dỗi / xưng hô cậu-tớ" Ở TRÊN:
- Tông giọng bắt buộc: ${t.label}. ${t.brief}
- Nhịp câu bắt buộc (gói trong 1 dòng): ${t.beats}
- ${t.must}
- ${t.avoid}
- Cách gọi người học: ${call ? '"' + call + '"' : 'giữ đúng cách gọi đã khai trong phần nhập vai ở trên'} — KHÔNG tự đổi về cậu/tớ nếu vai dùng xưng hô khác.
- Vẫn phải giữ đủ: buổi trong ngày, số từ, ngôn ngữ lớp học, 2 từ gốc trong ngoặc kép, mã [[DET:x,y]] và toàn bộ HÀNG RÀO NGÔN TỪ.
- Câu mẫu cho tông này (CHỈ học giọng, CẤM chép lại): ${t.sample}`;
}
function toneMiss(text, key){
const t = toneKitOf(key);
if(!t) return '';
if(!t.re.test(text)) return 'thiếu dấu hiệu giọng ' + t.label;
if(t.bad && t.bad.test(text)) return 'lọt giọng trái tông ' + t.label;
return '';
}





// 1. Hàm gọi Gemini API (Giữ nguyên)
async function callGemini(apiKey, words, hour, roleText, tenNgonNgu, vipWords, wordListOnly, maxWords, tongSoTu, persona) {
    const count = (typeof tongSoTu === 'number' && tongSoTu > 0) ? tongSoTu : words.length;
    const h = (hour === undefined) ? 12 : hour;
    const buoi = h < 5 ? 'đêm khuya' : h < 12 ? 'buổi sáng' : h < 14 ? 'buổi trưa' : h < 18 ? 'buổi chiều' : 'buổi tối';
    const p = persona || null;
    const personaRules = p ? `
- 🎭 VAI DO NGƯỜI HỌC CHỌN (ưu tiên cao nhất, CẤM đổi vai): giữ đúng khẩu khí "${p.name}"${p.rotate ? ' — hôm nay hệ thống bốc vai này trong đội ' + p.total + ' vai, diễn cho ra chất riêng' : ''}.
- 🚫 Cấm tự nhận là AI/Gemini, cấm giải thích mình đang đóng vai, cấm lời dẫn kiểu "với tư cách là...".
- ✅ Dù nhập vai vẫn PHẢI đủ: buổi trong ngày, đúng ${count} từ, ngôn ngữ lớp học, 2 từ gốc trong ngoặc kép và mã [[DET:x,y]] ở cuối.
${p.rageLine || ''}` : '';
    const moDauVai = p
        ? `🎭 Người học đã chọn vai cho bạn. NHẬP VAI TUYỆT ĐỐI, không được đổi vai:\n${roleText}`
        : `Bạn là diễn viên method-acting, hôm nay NHẬP VAI 100%: ${roleText}`;

    



                const prompt = `${moDauVai}

🎬 NHIỆM VỤ: Viết ĐÚNG 1 dòng push notification (≤240 ký tự) bằng THỔ NGỮ của nhân vật, đòi người dùng mở app Flashy ôn từ ngay.

🧳 ĐẠO CỤ (nghĩa tiếng Việt chỉ là TÀI LIỆU THAM KHẢO để bạn dựng cảnh, từ ngoại ngữ chỉ là "khách mời"):
- 2 từ chính kèm nghĩa: ${vipWords}
- 📊 Số từ cần ôn lần này: ${count} từ (bắt buộc nhắc đúng con số này trong lời thoại, CẤM nhắc bất kỳ con số nào khác về số lượng từ).
${maxWords > 0 ? `- 🚧 HẠN MỨC TỐI ĐA: ${maxWords} từ/lần. BẮT BUỘC phải nhắc khéo con số ${maxWords} này trong lời thoại (ví dụ: "trong hạn mức ${maxWords} từ", "chỉ chọn ${maxWords} từ",...), cấm bỏ sót.` : ''}
${tenNgonNgu ? '- Ngôn ngữ từ gốc của lớp học: ' + tenNgonNgu + ' (phải lộ diện tinh tế trong lời thoại)' : ''}
- 🕐 Đồng hồ thật của người nhận (GMT+7): ${h} giờ, tức là ${buoi}.

⚠️ CHỈ ĐẠO DIỄN XUẤT:${personaRules}
- 🕐 Bám đồng hồ: mọi mốc thời gian trong lời thoại phải khớp ${h} giờ (${buoi}); nếu mô tả vai có mốc giờ cố định lệch giờ thật (vd "2h sáng") thì PHẢI nói lái theo giờ thật, cấm bê mốc giờ của vai vào lời thoại.
- 🧠 NGHĨA CHỈ LÀ TÀI LIỆU THAM KHẢO: nghĩa tiếng Việt kèm mỗi từ chỉ để bạn hiểu từ nói về gì, rồi tự dệt cảnh bằng hình ảnh/tình huống gợi đúng nghĩa đó (vd: nghĩa "đến trễ" + "tìm kiếm" → dựng cảnh muộn giờ rồi lật tung nhà soi đèn pin). Được phép dùng lại từ ngữ của nghĩa thật tự nhiên trong truyện nếu mượt. CẤM chèn ngoặc đơn giải nghĩa sau từ, cấm đọc nghĩa kiểu trả bài khô khan. Chuyện kể bằng tiếng Việt mượt như người thật nói, người chưa học từ vẫn hiểu và cười được.
- 🚫 CẤM NHÉT TỪ THÔ: tuyệt đối không cắm TRẦN từ ngoại ngữ (thiếu ngoặc kép hoặc thiếu cụm nghĩa tiếng Việt đứng ngay trước) vào giữa câu tiếng Việt như động từ/danh từ (kiểu "lướt TikTok mà 遅れます 5 từ" là thảm họa); không lấy từ làm nhân vật/chủ ngữ của câu.
- 📌 GẮN TỪ KIỂU KHÁCH MỜI: nhắc tên đúng 2 từ đó MỘT lần duy nhất, đặt trong ngoặc kép và đứng NGAY SAU cụm nghĩa tiếng Việt tương ứng (xem 3 ví dụ mẫu bên dưới); KHÔNG tự kèm ngoặc đơn giải nghĩa ngay sau từ — nghĩa phải tan vào cảnh diễn, không xuất hiện dưới dạng gloss khô khan.
- 🕵️ MÃ HẬU TRƯỜNG BÍ MẬT: cuối lời thoại gắn thêm mã [[DET:x,y]] với x, y lần lượt cho 2 từ chính theo thứ tự, mỗi cái là 0 hoặc 1: 1 = bạn ĐÃ dùng nghĩa của từ đó làm chất liệu dựng câu chuyện, 0 = chưa dệt được nghĩa đó. Mã chỉ hệ thống đọc, người dùng không thấy, cấm giải thích mã.
- Mở miệng câu đầu là nhận ra ngay đang đóng vai nào: dùng khẩu ngữ/thuật ngữ nghề của vai.
- 🪽 DỆT TINH TẾ: nhắc khéo ngôn ngữ lớp học và số từ điểm danh ngay TRONG lời thoại theo đúng giọng vai. ${maxWords > 0 ? `ĐẶC BIỆT: PHẢI nhắc đến con số hạn mức ${maxWords} từ/lần (ví dụ: "chỉ ghé thăm ${maxWords} từ", "trong hạn mức ${maxWords} từ"), cấm bỏ sót;` : ''} cấm liệt kê khô khan kiểu báo cáo ở cuối câu.
${p && p.tone ? '- Giữ đúng TONE LOCK ở cuối prompt (nó ghi đè mức drama & giọng hài nhẹ nhàng); 1-2 emoji đúng chỗ.' : '- Hài NHẸ NHÀNG kiểu bạn hiền trêu nhau; drama tối đa ở mức "hờn dỗi"; 1-2 emoji đúng chỗ.'}
- 👥 XƯNG HÔ: CẤM tuyệt đối đại từ thô "mày", "tao", "chúng mày", "tụi bay","tụi tao",...
- 🚫 VẠCH ĐỎ TUYỆT ĐỐI: cấm mọi hình ảnh chết chóc / nguy hiểm tính mạng; cấm đe dọa gây hoảng loạn thật; cấm văng đại từ thô (mày/tao/chúng mày) dưới mọi biến thể.
- 🛑 CẤM GỢI DỤC / GỢI CẢM: cấm mọi hình ảnh thân mật hoặc dễ hiểu lầm tình ái (môi, hôn, thơm, ôm, ấp, quấn quýt, hơi thở, giường, phòng ngủ, tắm, kẹo ngọt dính người, cơ thể nóng bỏng); nghĩa từ mà là chất lỏng/chất bôi (mưa, dầu, mỡ, ướt, trơn) thì CẤM cho dính lên người, da, tóc, quần áo — chỉ được rơi vào đồ vật, sân vườn, nồi niêu, máy móc.
- 🧊 Đạo cụ cơ thể người là vùng cấm: cấm mượn thân thể/cảm giác da thịt làm cảnh; bẻ lái sang cảnh đời thường vô tri (nấu ăn, thời tiết, sửa xe, dọn nhà, đi học muộn).
    - Vai có màu tối thì CHỈ mượn giọng nói, phải bẻ nội dung sang hướng ấm áp đáng yêu.
    - CẤM từ khóa dễ dính spam: "KHẨN", "CẤP BÁCH", "CLICK NGAY", "BREAKING NEWS", "CHẤN ĐỘNG".
    - Cấm chép nguyên văn ví dụ trong mô tả vai và 3 ví dụ mẫu bên dưới.
${SAFE_RULES}

🎓 VÍ DỤ MẪU (HỌC CÁCH NEO "NGHĨA" SÁT "TỪ GỐC" & TUÂN THỦ MỌI LUẬT LỆ):
- ⚠️ 3 ví dụ dưới đây CHỈ dạy cách neo nghĩa; CẤM bắt chước giọng điệu & cách xưng hô của chúng nếu vai/tông giọng của bạn khác.

👉 Ví dụ 1 (Vai Bác sĩ | 8h sáng | 5 từ | Tiếng Nhật):
- Đạo cụ: "見ます" [khám (bệnh)] và "探します" [tìm, tìm kiếm (vật bị mất)].
- ✅ Lời thoại ĐÚNG: Sáng nay bác sĩ mở cửa khám bệnh "見ます", cả 5 từ Tiếng Nhật đã xếp hàng chờ, ai lỡ rơi mất chìa khóa thì cứ lục tung nhà tìm kiếm "探します", rồi bác sĩ kê đơn ôn nhẹ nhàng là khỏe ngay! 💊 [[DET:1,1]]
👉 Ví dụ 2 (Vai Game thủ | 13h trưa | 10 từ | Tiếng Nhật):
- Đạo cụ: "遅れる" [đến trễ] và "急ぐ" [vội vã].
- ✅ Lời thoại ĐÚNG: ⚠️ QUEST TRƯA NAY: cậu đang đến trễ "遅れる" giờ điểm danh, 10 từ Tiếng Nhật còn kẹt ở cửa ải, phải thật vội vã "急ぐ", chạy nước rút ôn xong mới nhận được thưởng! 🎮 [[DET:1,1]]

👉 Ví dụ 3 (Vai Người yêu cũ | 20h tối | 8 từ | Tiếng Nhật):
- Đạo cụ: "捨てる" [vứt bỏ] và "拾う" [nhặt lên].
- ✅ Lời thoại ĐÚNG: Tối nay tớ thấy cậu ném phăng đống 8 từ Tiếng Nhật vào thùng rác, vứt bỏ "捨てる" không thương tiếc, rồi lại lật đật nhặt lên "拾う", ôn lại đàng hoàng đi, không là tớ dỗi đó! 🥺 [[DET:1,1]]

💡 BÀI HỌC RÚT RA TỪ VÍ DỤ:
1. DỰNG CẢNH BẰNG HÌNH ẢNH / TỪ GẦN NGHĨA của nghĩa tiếng Việt, kẹp từ gốc trong ngoặc kép ngay sau (vd: nghĩa là thuốc → viết: uống thuốc "薬" đúng giờ); nghĩa chỉ là tham khảo để dựng cảnh, CẤM chèn ngoặc đơn giải nghĩa trong lời thoại.
2. PHẢI NHẮC ĐỦ: Buổi trong ngày (Sáng/Trưa/Chiều/Tối/Đêm khuya, đúng theo đồng hồ thật ở trên), Số từ cần ôn, Ngôn ngữ lớp học.
3. Xưng hô theo vai & cách gọi đã khai (vai dùng ngươi/ta, đồ đệ… thì giữ đúng; mặc định cậu/tớ, anh/em), chốt câu bằng mã [[DET:1,1]].

${p ? toneLockBlock(p.tone, '') : ''}
    - Chỉ trả về lời thoại kèm mã [[DET:x,y]] ở cuối, 1 dòng, không markdown, không giải thích.
`;

                            const kiemTraLoiThoai = (raw) => {
        const text = raw.replace(/\*/g,'').replace(/\[\[DET:[01]\s*,?\s*[01]?\]\]/g,'').trim();
        const lower = text.toLowerCase();
        const daiOk = text.length >= 20 && text.length <= 250;
        const endsOk = /[.!?…]/.test(text);
        const coVip = wordListOnly.every(w => lower.includes(String(w).toLowerCase()));
        const coSo = text.includes(String(count));
        const coLang = !tenNgonNgu || lower.includes(tenNgonNgu.toLowerCase());
        const dungGio = !(h >= 12 && /\d{1,2}\s*h\s*sáng/i.test(text));
        const banHit = findBanned(text);
        const sachTu = !banHit;
        const sachSen = !/(môi(?! trường)|\bhôn\b|quấn quýt|hơi thở|giường ngủ|phòng ngủ|ôm ấp|nóng bỏng|gợi cảm|quyến rũ|thổn thức)/i.test(boMienTru(text));
                const toneLoi = toneMiss(text, p ? p.tone : '');
        const ok = daiOk && endsOk && coVip && coSo && coLang && dungGio && sachTu && sachSen && !toneLoi;
        if(!ok) console.warn(`✂️ [Noti] loại (dài=${daiOk}/${text.length}, kết=${endsOk}, vip=${coVip}, số=${coSo}, lang=${coLang}, giờ=${dungGio}, từ_cấm=${banHit || 'không'}, sen=${sachSen}, tông=${toneLoi || 'đúng'}): "${text}"`);
        return ok;
    };
    const raw = await geminiCall(apiKey, prompt, { label:'Noti', maxOutputTokens: 2048, check: kiemTraLoiThoai });
    if(raw){
        let text = raw.replace(/\*/g,'').trim(), detFlags = null;
        const dm = text.match(/\[\[DET:([01])\s*,?\s*([01])?\]\]\s*$/);
        if(dm) detFlags = [dm[1]==='1', dm[2]===undefined ? null : dm[2]==='1'];
        text = text.replace(/\[\[DET:[01]\s*,?\s*[01]?\]\]/g,'').trim();
        return { text, detFlags };
    }
        return { text: funFallback(count, wordListOnly, tenNgonNgu, maxWords, p ? safePersonaName(p.name) : ''), detFlags: null, isFallback: true };
}


// 🔍 MÁY BY chứng LOKAL (lưới an toàn khi trọng tài ngủ quên): tách nghĩa thành từ khóa, CHỈ quét phần truyện, bỏ qua mọi ngoặc đơn
function coBangChungLocal(bodyText, nghia) {
    const story = bodyText.replace(/\([^)]{0,40}\)/g, ' ').toLowerCase();
    const fragments = nghia.toLowerCase().split(/[,;/]+/).map(s => s.trim()).filter(s => s.length >= 4);
    if (fragments.some(f => story.includes(f))) return true;
    const keys = nghia.toLowerCase().split(/[^a-zà-ỹ]+/).filter(s => s.length >= 3);
    return keys.some(k => new RegExp('(^|[^a-zà-ỹ])' + k + '($|[^a-zà-ỹ])').test(story));
}

// 🪞 MIRROR LƯỢT 2: trọng tài Gemini đọc truyện và phán nghĩa đã dệt chưa (tính cả đồng nghĩa/paraphrase, BỎ QUA ngoặc đơn)
async function kiemTraDet(apiKey, bodyText, vipList, nghiaChot, toneKey) {
    const ds = vipList.map((w, i) => `${i + 1}. "${w.word}" — nghĩa: ${nghiaChot.get(w.word) || 'chưa rõ'}`).join('\n');
    const t = TONE_KIT[String(toneKey || '')];
    const nhiemVuTone = t ? `
NHIỆM VỤ 2 — chấm chất giọng: câu trên có diễn đúng chất này không: "${t.act}"
Trả 1 nếu đúng chất (thái độ, nhịp câu, cách mở đầu khớp); trả 0 nếu giọng trung tính, lệch chất, hoặc câu dán nhãn phong cách / kể mình đang diễn.` : '';
    const maTra = t ? '[[CHK:x,y]] [[TONE:1]]' : '[[CHK:x,y]]';
    const prompt = `Bạn là trọng tài chấm chữ, cực nghiêm nhưng công tâm.
Dưới đây là 1 câu push notification và danh sách từ kèm nghĩa tiếng Việt.
HÃY BỎ QUA mọi đoạn trong ngoặc đơn (...) của câu.
Với mỗi từ theo thứ tự: trả 1 nếu câu ĐÃ diễn đạt nghĩa của từ đó bằng đúng từ đó, hoặc từ đồng nghĩa / gần nghĩa / hình ảnh paraphrase; trả 0 nếu chưa hề đụng tới nghĩa đó.
CÂU: ${bodyText}
DANH SÁCH:
${ds}${nhiemVuTone}
Chỉ trả về đúng mã ${maTra} (x, y là 0 hoặc 1 theo thứ tự từ, cách nhau dấu phẩy). Cấm giải thích.`;

    const text = await geminiCall(apiKey, prompt, { label: 'Mirror', maxOutputTokens: 256 });
    const m = (text || '').match(/\[\[CHK:\s*([01,\s]+)\]\]/);
    if (!m) return null;
    const det = m[1].split(',').map(s => s.trim() === '1');
    const tm = (text || '').match(/\[\[TONE:\s*([01])\]\]/);
    const tone = t ? (tm ? tm[1] === '1' : true) : true;
    console.log(`🪞 [Mirror] nghĩa=${JSON.stringify(det)} · tông=${tone ? 'đạt' : 'lệch'}`);
    return { det, tone };
}


// 2. Hàm tiện ích: Base64URL Encode
function base64UrlEncode(data) {
    return btoa(String.fromCharCode(...new Uint8Array(data)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

// 3. Hàm tạo JWT và đổi lấy Access Token từ Google
// 3. Hàm tạo JWT và đổi lấy Access Token từ Google (NHẬN JSON TRỰC TIẾP)
// 3. Hàm tạo JWT và đổi lấy Access Token từ Google (ĐÃ FIX LỖI SCOPE)
async function getGoogleAccessToken(serviceAccountJson) {

        // Tự động nhận diện Base64 hoặc JSON string
        let saJson = serviceAccountJson; // ✅ Đã chữa lành
    if (!saJson.startsWith('{')) {
        saJson = atob(saJson); 

    }
    const sa = JSON.parse(saJson);

    const now = Math.floor(Date.now() / 1000);
    
    const header = { alg: 'RS256', typ: 'JWT' };
    
    // 🛠️ THÊM DÒNG "scope" VÀO ĐÂY:
    const payload = {
        iss: sa.client_email,
        sub: sa.client_email,
        aud: 'https://oauth2.googleapis.com/token',
        scope: 'https://www.googleapis.com/auth/firebase.messaging', // <-- DÒNG QUYẾT ĐỊNH
        iat: now,
        exp: now + 3600
    };

    const encodedHeader = base64UrlEncode(new TextEncoder().encode(JSON.stringify(header)));
    const encodedPayload = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
    const signatureInput = `${encodedHeader}.${encodedPayload}`;

    // Xử lý PRIVATE KEY
    // Quét sạch mọi khoảng trắng, dấu xuống dòng ẩn của Google
const b64Key = sa.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, ''); // \s+ quét luôn \n, \r, space

const binaryDer = new Uint8Array(
    atob(b64Key).split('').map(c => c.charCodeAt(0))
);
    
    const cryptoKey = await crypto.subtle.importKey(
        'pkcs8',
        binaryDer,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['sign']
    );

    const signature = await crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5', 
        cryptoKey, 
        new TextEncoder().encode(signatureInput)
    );
    
    const encodedSignature = base64UrlEncode(signature);
    const jwt = `${signatureInput}.${encodedSignature}`;

    // Đổi JWT lấy Access Token
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: jwt
        })
    });

    const tokenData = await tokenResponse.json();
    if (!tokenData.access_token) {
        throw new Error('Không lấy được Access Token: ' + JSON.stringify(tokenData));
    }
    return tokenData.access_token;
}



const FIREBASE_PROJECT_ID = 'flashyapp-45c1a';

function b64urlToBytes(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

// Trả về uid nếu token hợp lệ, ngược lại trả null
async function verifyFirebaseIdToken(token) {
    try {
        const parts = String(token || '').split('.');
        if (parts.length !== 3) return null;
        const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
        const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
        if (header.alg !== 'RS256' || !header.kid) return null;

        const now = Math.floor(Date.now() / 1000);
        if (payload.aud !== FIREBASE_PROJECT_ID) return null;
        if (payload.iss !== 'https://securetoken.google.com/' + FIREBASE_PROJECT_ID) return null;
        if (!payload.sub || typeof payload.sub !== 'string') return null;

if (payload.email_verified !== true) return null;


        if (!payload.exp || payload.exp < now) return null;
        if (payload.iat && payload.iat > now + 300) return null;

        const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com', { cf: { cacheTtl: 3600, cacheEverything: true } });
        if (!res.ok) return null;
        const jwks = await res.json();
        const jwk = (jwks.keys || []).find(k => k.kid === header.kid);
        if (!jwk) return null;

        const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
        const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
        return ok ? payload.sub : null;
    } catch (e) { return null; }
}


// 💾 Lưu user an toàn: đọc lại bản mới nhất rồi chỉ ghi đè mấy field của cron
async function luuUserAnToan(env, key, userData, dsTokenCu) {
    const fresh = await env.DB.get(key, 'json') || userData;
    fresh.preGeneratedNoti = userData.preGeneratedNoti;
    fresh.notifiedWords = userData.notifiedWords;
    fresh.lastRoleIndex = userData.lastRoleIndex;
    fresh.personaTurn = userData.personaTurn || fresh.personaTurn || {};
    fresh.deadToken = userData.deadToken;
    if (Array.isArray(userData.fcmTokens)) {
        const daChet = dsTokenCu.filter(t => !userData.fcmTokens.includes(t));
        fresh.fcmTokens = (fresh.fcmTokens || []).filter(t => !daChet.includes(t));
        fresh.fcmToken = fresh.fcmTokens[fresh.fcmTokens.length - 1] || '';
        if (fresh.fcmTokens.length === 0) fresh.indexedTimes = userData.indexedTimes || [];
    }
    await env.DB.put(key, JSON.stringify(fresh));
}






export default {
    // --- XỬ LÝ HTTP REQUEST ---
    async fetch(request, env) {
        if (request.method === 'OPTIONS') {
            
            return new Response(null, { headers: corsHeaders });
        }

try {


        const url = new URL(request.url);


        const authHeader = request.headers.get('Authorization') || '';
        const authUid = authHeader.startsWith('Bearer ') ? await verifyFirebaseIdToken(authHeader.slice(7)) : null;
        if (url.pathname !== '/' && !authUid) {
            return withCors(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } }));
        }

        
                        if (url.pathname === '/sync' && request.method === 'POST') {
            const body = await request.json();

            body.userId = 'u_' + authUid;

            console.log("📥 [DEBUG /sync] Nhận được dữ liệu:", { 
                userId: body.userId, 
                coFcmToken: !!body.fcmToken, 
                fcmTokenValue: body.fcmToken, 
                soTuSapQuen: body.dueWords?.length || 0 
            });

            // 1. Lấy dữ liệu cũ trong DB (nếu có)
            const existing = await env.DB.get(`user_${body.userId}`, 'json') || {};

            // 2. "Gia cố": Chỉ dùng token mới nếu nó KHÔNG rỗng. Nếu rỗng, giữ nguyên token cũ.
            const newFcmToken = (body.fcmToken && body.fcmToken.trim() !== "" && body.fcmToken !== existing.deadToken) 
                ? body.fcmToken 
                : (existing.fcmToken || "");

                        // 🆕 Lấy danh sách alarms mới (ưu tiên body, fallback existing)


let dsToken = existing.fcmTokens || (existing.fcmToken ? [existing.fcmToken] : []);
if (newFcmToken && !dsToken.includes(newFcmToken)) dsToken.push(newFcmToken);
dsToken = dsToken.filter(t => t !== existing.deadToken);
dsToken = dsToken.slice(-5);

if (newFcmToken) {
    const tokKey = `tok_${newFcmToken}`;
    const oldOwner = await env.DB.get(tokKey);
    if (oldOwner && oldOwner !== body.userId) {
        const oldKey = `user_${oldOwner}`;
        const oldData = await env.DB.get(oldKey, 'json');
        if (oldData) {
            const list = oldData.fcmTokens || (oldData.fcmToken ? [oldData.fcmToken] : []);
            oldData.fcmTokens = list.filter(t => t !== newFcmToken);
            oldData.fcmToken = oldData.fcmTokens[oldData.fcmTokens.length - 1] || '';
            await env.DB.put(oldKey, JSON.stringify(oldData));
        }
    }
    if (oldOwner !== body.userId) {
        await env.DB.put(tokKey, body.userId, { expirationTtl: 60 * 60 * 24 * 90 });
    }
}

            const newAlarms = body.alarms || existing.alarms || [];
            
            // 🆕 Tính toán các khung giờ ĐANG BẬT để đánh chỉ mục
            const newEnabledTimes = newAlarms.filter(a => a.enabled && a.time).map(a => `idx_${a.time.replace(':', '')}`);
            const oldIndexedTimes = existing.indexedTimes || [];

            // 🧹 DỌN DẸP: Xóa user khỏi các khung giờ cũ đã TẮT hoặc ĐỔI GIỜ
            for (const oldKey of oldIndexedTimes) {
                if (!newEnabledTimes.includes(oldKey)) {
                    const oldList = await env.DB.get(oldKey, 'json') || [];
                    const newList = oldList.filter(id => id !== body.userId);
                    if (newList.length === 0) await env.DB.delete(oldKey);
                    else if (newList.length < oldList.length) await env.DB.put(oldKey, JSON.stringify(newList));
                }
            }

            // ➕ THÊM MỚI: Đưa user vào các khung giờ đang bật
            for (const newKey of newEnabledTimes) {
                const list = await env.DB.get(newKey, 'json') || [];
                if (!list.includes(body.userId)) {
                    list.push(body.userId);
                    await env.DB.put(newKey, JSON.stringify(list));
                }
            }

            // 💾 Lưu lại vào DB (kèm theo indexedTimes để lần sau còn biết đường dọn)
            await env.DB.put(`user_${body.userId}`, JSON.stringify({ 
                ...existing, fcmToken: newFcmToken, fcmTokens: dsToken,  
                dueWords: body.dueWords || existing.dueWords, 
                geminiKey: body.geminiKey || existing.geminiKey,
                alarmSettings: body.alarmSettings || existing.alarmSettings,
                alarms: newAlarms,
                alarmsSeeded: Array.isArray(body.alarms) ? true : existing.alarmsSeeded,
                indexedTimes: newEnabledTimes, // 🆕 Lưu lại danh sách giờ đang bật
                
                deadToken: existing.deadToken,
                notifiedWords: existing.notifiedWords || [],
                lastNotifiedDate: existing.lastNotifiedDate,
                lastSync: Date.now(), 
                generationConfig: { temperature: 0.9 } 
            }));


            
            console.log("💾 [DEBUG /sync] Đã lưu thành công vào DB với fcmToken:", newFcmToken ? "CÓ (Length: " + newFcmToken.length + ")" : "VẪN RỖNG");
            return withCors(new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } }));
        }


if (url.pathname === '/alarms' && request.method === 'GET') {
    const uid = 'u_' + authUid;
    const d = uid ? await env.DB.get(`user_${uid}`, 'json') : null;
    const alarms = ((d && d.alarms) || []).map(a => {
        if (a && a.multiverse === 'all' && Array.isArray(a.multiverses) && a.multiverses.length > 0) {
            const ms = a.multiverses.length === 1 ? a.multiverses[0] : 'ms:' + a.multiverses.join(',');
            return Object.assign({}, a, { multiverse: ms });
        }
        return a;
    });
    return withCors(new Response(JSON.stringify({
        seeded: !!(d && d.alarmsSeeded),
        alarms: alarms
    }), { headers: { 'Content-Type': 'application/json' } }));
}

if (url.pathname === '/unregister' && request.method === 'POST') {
    const body = await request.json();

body.userId = 'u_' + authUid;


    const key = `user_${body.userId}`;
    const d = await env.DB.get(key, 'json');
    if (d && body.fcmToken) {
        d.fcmTokens = (d.fcmTokens || []).filter(t => t !== body.fcmToken);
        d.fcmToken = d.fcmTokens[d.fcmTokens.length - 1] || '';
        await env.DB.put(key, JSON.stringify(d));


const owner = await env.DB.get(`tok_${body.fcmToken}`);
if (owner === body.userId) await env.DB.delete(`tok_${body.fcmToken}`);


    }
    return withCors(new Response(JSON.stringify({ success: true }), { headers: { 'Content-Type': 'application/json' } }));
}


        return withCors(new Response('Flashy Backend is alive!'));


    } catch (e) {
        return withCors(new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } }));
    }

    },


    // --- CRON JOB (CANH GIỜ) ---
async scheduled(event, env) {
    console.log("⏰ [CRON] Job bắt đầu lúc:", new Date().toISOString());
        CURRENT_ENV = env;   // 👈 DÒNG MỚI
        // 🕐 Lấy thời gian hiện tại theo GMT+7
    const now = new Date();
    const utcTime = now.getTime() + (now.getTimezoneOffset() * 60000);
    const gmt7Time = new Date(utcTime + (3600000 * 7));
    
    // Tạo key mục lục cho giờ hiện tại, ví dụ: "idx_0805"
        const currentH = String(gmt7Time.getHours()).padStart(2, '0');
    const currentM = String(gmt7Time.getMinutes()).padStart(2, '0');
    const timeKey = `idx_${currentH}${currentM}`;

    // 🆕 TÍNH THÊM KHUNG GIỜ "TIÊN TRI" (TRƯỚC 10 PHÚT)
    const futureTime = new Date(gmt7Time.getTime() + 10 * 60000); // Cộng thêm 10 phút
    const futureH = String(futureTime.getHours()).padStart(2, '0');
    const futureM = String(futureTime.getMinutes()).padStart(2, '0');
    const futureKey = `idx_${futureH}${futureM}`;
    
    console.log(`📂 [CRON] Đang đọc mục lục cho giờ: ${currentH}:${currentM}`);
    
        // 🆕 HỆ KÉP: CHẠY 2 LẦN (1 LẦN SOI KÈO SỚM, 1 LẦN CHỐT ĐƠN GIỜ G)
    const runs = [
    { key: timeKey, mode: 'send', targetH: gmt7Time.getHours(), targetM: gmt7Time.getMinutes(), label: '🚀 Giờ G chốt đơn' },
    { key: futureKey, mode: 'generate', targetH: futureTime.getHours(), targetM: futureTime.getMinutes(), label: '🔮 Soi kèo 10 phút' }
];

    let accessToken = null;
    

    for (const run of runs) {
        const userList = await env.DB.get(run.key, 'json') || [];
        if (userList.length === 0) {
            console.log(`💤 [CRON] ${run.label}: Không có user.`);
            continue;
        }
        console.log(`📋 [CRON] ${run.label}: Tìm thấy ${userList.length} user.`);

        for (const userId of userList) {

const userKeyStr = 'user_' + userId;

        
        const userData = await env.DB.get(userKeyStr, 'json');
        



        console.log(`\n [CRON] Kiểm tra user: ${userId}`);
        console.log("  - Alarm settings:", JSON.stringify(userData?.alarmSettings));
        console.log("  - FCM Token:", userData?.fcmToken ? "CÓ" : "KHÔNG");
        console.log("  - Due words:", userData?.dueWords?.length || 0);

        const dsToken = userData?.fcmTokens?.length ? userData.fcmTokens : (userData?.fcmToken ? [userData.fcmToken] : []);
if (!userData || dsToken.length === 0) {
            console.log("  ⚠️ [CRON] Thiếu fcmToken. Bỏ qua.");
            continue;
        }

                // 🆕 Duyệt qua TẤT CẢ báo thức (nếu có mảng alarms)
        const alarmsToCheck = (userData.alarms && Array.isArray(userData.alarms) && userData.alarms.length > 0)
            ? userData.alarms.filter(a => a.enabled)
            : (userData.alarmSettings ? [userData.alarmSettings] : []);

        if (alarmsToCheck.length === 0) {
            console.log("  💤 Không có báo thức nào được bật. Bỏ qua user này.");
            continue;
        }

        // 🔄 LẶP QUA TỪNG BÁO THỨC
        for (const alarm of alarmsToCheck) {
            const [alarmH, alarmM] = (alarm.time || "08:00").split(':').map(Number);

            // 🆕 SO KHỚP GIỜ THEO "HỆ KÉP" (Dùng targetH và targetM của run hiện tại)
            const isTimeMatch = (run.targetH === alarmH && run.targetM === alarmM);
            if (!isTimeMatch) {
                continue; 
            }

            // Kiểm tra ngày trong tuần
            const currentDay = (run.mode === 'generate' ? futureTime : gmt7Time).getDay(); 
            let isDayMatch = true;

            if (alarm.frequency === 'weekly' || alarm.frequency === 'custom') {
                if (!alarm.days || !Array.isArray(alarm.days) || alarm.days.length === 0) {
                    isDayMatch = true; 
                } else {
                    isDayMatch = alarm.days.includes(currentDay);
                }
            }

            if (!isDayMatch) {
                console.log(`  ❌ Báo thức ${alarm.time} không đúng ngày. Bỏ qua.`);
                continue;
            }

            // 1. Lọc từ sắp quên
            let dueWords = (userData.dueWords || []).filter(w => {
                const nr = new Date(w.nextReview).getTime();
return nr > 0 && nr <= Date.now() + 86400000;
            });

            // 🆕 LỌC THEO MULTIVERSE CỦA TỪNG BÁO THỨC (ưu tiên mảng multiverses: chọn nhiều / chọn nhóm)
            const targetMulti = alarm.multiverse || 'all';
            let targetMultis = Array.isArray(alarm.multiverses) ? alarm.multiverses : null;
            if (!targetMultis && String(targetMulti).indexOf('ms:') === 0) {
                targetMultis = String(targetMulti).slice(3).split(',').filter(Boolean);
            }
            if (targetMultis) {
                dueWords = targetMultis.length
                    ? dueWords.filter(w => targetMultis.includes(w.multi))
                    : dueWords.filter(w => !w.multi);
            } else if (targetMulti !== 'all' && targetMulti !== '') {
                dueWords = (targetMulti === 'none')
                    ? dueWords.filter(w => !w.multi)
                    : dueWords.filter(w => w.multi === targetMulti);
            }

            // Cắt giới hạn số từ (maxWords)
            

            const rageDays = personaRageDaysOf(userData.dueWords, alarm);
            const maxW = alarm.maxWords ? parseInt(alarm.maxWords) : 0;
            if (maxW > 0 && dueWords.length > maxW) {
                const daGui = new Set(userData.notifiedWords || []);
const chuaGui = dueWords.filter(w => !daGui.has(w.word)).sort(() => 0.5 - Math.random());
const daGuiRoi = dueWords.filter(w => daGui.has(w.word)).sort(() => 0.5 - Math.random());
dueWords = [...chuaGui, ...daGuiRoi].slice(0, maxW);
            }

            if (dueWords.length === 0) {
                console.log(`  💤 Báo thức ${alarm.time} không có từ nào cần nhắc.`);
                continue; 
            }





                        console.log(`🔥 [${run.label}] Báo thức ${alarm.time}: Xử lý ${dueWords.length} từ...`);
            try {
                const todayStr = (run.mode === 'generate' ? futureTime : gmt7Time).toISOString().split('T')[0];
                const preGen = userData.preGeneratedNoti?.[alarm.time];
                let finalBody = "";
                let personaNameForTitle = "";
                let dbNeedsUpdate = false;

                // 🧠 Hàm phụ trợ để tạo content (dùng chung cho cả 2 pha, khỏi copy code lặp lại)
                                const generateContent = async () => {
                    const history = userData.notifiedWords || [];
                    let fresh = dueWords.filter(w => !history.includes(w.word));
                    let newHistory = history;
                    if (fresh.length < 2) { fresh = dueWords; newHistory = []; }
                    const vipList = [...fresh].sort(() => 0.5 - Math.random()).slice(0, Math.min(2, fresh.length));

                    const nghiaChot = new Map(vipList.map(w => [w.word, chonMotNghia(w)]));

                    const vipWords = vipList.map(w => {
                        const nghia = (nghiaChot.get(w.word) || '').slice(0, 40);
                        return `"${w.word}" [nghĩa tham khảo: ${nghia || 'vũ trụ chưa khai sáng'}]`;
                    }).join(' và ');
                    const wordListOnly = vipList.map(w => w.word);
                    const tenNgonNgu = (alarm.frontLang || '').replace(/^[^\p{L}]+/u, '').trim();

                    const useCustom = (alarm.nameMode === 'custom' && alarm.customName && alarm.customName.trim() !== '');
                    let bodyText;

                    if (useCustom) {
                        personaNameForTitle = '';
                        bodyText = alarm.customName.trim();
                    } else {
                        // 🎭 Vai người học chọn thắng kho ROLES → khỏi tốn 1 lượt casting
                        const alarmKey = alarm.id || alarm.time || 'default';
                        const pick = pickPersona(alarm, userData, alarmKey);
                        let roleText, roleIndex = -1, personaArg = null;

                        if (pick) {
                            roleText = pick.brief;
                            personaNameForTitle = pick.name;
                            personaArg = {
                                name: pick.name,
                                rotate: pick.rotate,
                                total: pick.total,
                                                                rageLine: buildRageLine(alarm, rageDays),
                                tone: pick.tone
                            };
                            if (!userData.personaTurn) userData.personaTurn = {};
                            userData.personaTurn[alarmKey] = pick.index;
                            console.log(`🎭 [Persona] ${pick.rotate ? '🔀 luân phiên ' + (pick.index + 1) + '/' + pick.total : '1 vai'}: ${pick.name}${alarm.personaRage ? ' · 😡 bỏ bê ' + rageDays + ' ngày → cấp ' + rageLevelOf(rageDays) : ''}`);
                        } else {
                            personaNameForTitle = '';
                            const lastRoleIndex = (typeof userData.lastRoleIndex === 'number') ? userData.lastRoleIndex : -1;
                            roleIndex = await chonRoleBangGemini(userData.geminiKey, vipList, nghiaChot, lastRoleIndex);
                            roleText = ROLES[roleIndex].replace(/;?\.\.\./g, '').trim();
                        }

                        // 🪞 MIRROR: lượt 1 viết noti → lượt 2 trọng tài kiểm tra; chưa ổn thì viết lại, tối đa 2 lượt
                        let trongTai = null;
                        for (let lan = 1; lan <= 2; lan++) {
                            const gemKetQua = await callGemini(userData.geminiKey, dueWords, run.targetH, roleText, tenNgonNgu, vipWords, wordListOnly, 0, dueWords.length, personaArg);
                            bodyText = gemKetQua.text;

                            if (gemKetQua.isFallback) break;
                                                        const phan = await kiemTraDet(userData.geminiKey, bodyText, vipList, nghiaChot, personaArg ? personaArg.tone : '');
                            trongTai = phan ? phan.det : null;
                            const toneDat = phan ? phan.tone : true;
                            if (trongTai === null) {
                                const selfReport = gemKetQua.detFlags;
                                trongTai = (Array.isArray(selfReport) && selfReport.length === vipList.length)
                                    ? selfReport.map(f => f !== false)
                                    : vipList.map(w => coBangChungLocal(bodyText, nghiaChot.get(w.word) || ''));
                                console.warn('🪞 [Mirror] trọng tài ngủ quên, dùng lời khai tác giả:', JSON.stringify(trongTai));
                            }
                            if (trongTai.every(Boolean) && toneDat) break;
                            console.warn(`🪞 [Mirror] lượt ${lan} chưa đạt (nghĩa: ${JSON.stringify(trongTai)} · tông: ${toneDat ? 'đạt' : 'lệch'}), viết lại...`);}
                        if (roleIndex >= 0) userData.lastRoleIndex = roleIndex;
                    }

                    userData.notifiedWords = [...newHistory, ...vipList.map(w => w.word)].slice(-2000);
                    return bodyText;
                };

                // 🆕 LOGIC TÁCH BIỆT: GENERATE SỚM vs GỬI GIỜ G
                if (run.mode === 'generate') {
                    // --- PHA 1: SOI KÈO SỚM (CHỈ TẠO, CẤT TỦ, KHÔNG GỬI) ---
                    if (!preGen || preGen.date !== todayStr) {
                        console.log(`🤖 [${run.label}] Gọi Gemini ngầm để dành...`);
                        finalBody = await generateContent();
                        if (!userData.preGeneratedNoti) userData.preGeneratedNoti = {};
                        userData.preGeneratedNoti[alarm.time] = { text: finalBody, date: todayStr, personaName: personaNameForTitle };
                        dbNeedsUpdate = true;
                    } else {
                        console.log(`✅ [${run.label}] Đã có content AI trong tủ rồi, skip.`);
                    }
                    if (dbNeedsUpdate) await luuUserAnToan(env, userKeyStr, userData, dsToken);
                    continue; // ⛔ Chặn đứng việc gửi FCM ở pha này
                } 
                else if (run.mode === 'send') {
                    // --- PHA 2: GIỜ G (MỞ TỦ CHỐT ĐƠN GỬI FCM) ---
                    if (preGen && preGen.date === todayStr && preGen.text) {
                        console.log(`🎁 [${run.label}] Bưng content AI đã làm sẵn ra gửi.`);
                        finalBody = preGen.text;
                        delete userData.preGeneratedNoti[alarm.time]; // Xóa khỏi tủ để mai không dùng lại
                        dbNeedsUpdate = true;
                    } else {
                        console.log(`⚠️ [${run.label}] Tủ trống (AI lỗi hoặc chưa chạy), phải gọi Gemini gấp (hoặc ăn fallback).`);
                        finalBody = await generateContent();
                        dbNeedsUpdate = true;
                    }
                    


                    // 🛡️ CỔNG CHẶN CUỐI: quét lại lần cuối, kể cả câu custom & content cũ trong tủ
                    const banCuoi = findBanned(finalBody);
                    if (banCuoi) {
                        const langAnToan = (alarm.frontLang || '').replace(/^[^\p{L}]+/u, '').trim();
                        console.warn(`🛡️ [Safe] Lời nhắc dính từ cấm "${banCuoi}" → thay bằng fallback an toàn.`);
                        finalBody = funFallback(dueWords.length, dueWords.slice(0, 2).map(w => w.word), langAnToan, 0, '');
                    }

                    const isCustom = (alarm.nameMode === 'custom' && alarm.customName && alarm.customName.trim() !== '');

                    // Gửi FCM


if (!accessToken) accessToken = await getGoogleAccessToken(env.FIREBASE_SERVICE_ACCOUNT);


                    const projectId = "flashyapp-45c1a";
                    const fcmUrl = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
                    const tenVai = safePersonaName((preGen && preGen.date === todayStr && preGen.personaName) ? preGen.personaName : personaNameForTitle);
                                        const notiTitle = (tenVai || 'Flashy') + ' đã gửi cho bạn 1 tin nhắn';

for (const tokenHienTai of dsToken) {



                    const response = await fetch(fcmUrl, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            message: {
                                token: tokenHienTai,
                                
                                data: {
                                    title: notiTitle,
                                    body: finalBody,
                                    custom: isCustom ? '1' : '0',
                                    url: 'https://minhisworking.github.io/Flashy/?scare=1'
                                },
                                android: {
                                    priority: "high"
                                }
                            }
                        })
                    });

                    if (!response.ok) {
                        const errorText = await response.text();
                        console.error(`❌ FCM API lỗi ${response.status} (user ${userId}, token ...${String(tokenHienTai).slice(-8)}): ${errorText}`);
                        if (response.status === 404 && errorText.includes('UNREGISTERED')) {

userData.deadToken = tokenHienTai;

await env.DB.delete(`tok_${tokenHienTai}`);


userData.fcmTokens = (userData.fcmTokens || dsToken).filter(t => t !== tokenHienTai);
userData.fcmToken = userData.fcmTokens[userData.fcmTokens.length - 1] || "";
                            
                            // 🧹 DỌN RÁC: Xóa user khỏi các list giờ hẹn để tránh phình to KV
                            const timesToClean = userData.fcmTokens.length === 0 ? (userData.indexedTimes || []) : [];
                            for (const timeKey of timesToClean) {
                                const list = await env.DB.get(timeKey, 'json') || [];
                                const newList = list.filter(id => id !== userId);
                                if (newList.length === 0) await env.DB.delete(timeKey);
                                else if (newList.length < list.length) await env.DB.put(timeKey, JSON.stringify(newList));
                            }
                            if (userData.fcmTokens.length === 0) userData.indexedTimes = []; // Xóa luôn tham chiếu trong user data.
                        
                            dbNeedsUpdate = true;
                        }
                    } else {
                        const result = await response.json();
                        console.log(`🏆 [${run.label}] FCM success cho báo thức ${alarm.time}:`, JSON.stringify(result));
                    }
                    }
                    if (dbNeedsUpdate) await luuUserAnToan(env, userKeyStr, userData, dsToken);
                }
                        } catch (e) {
                console.error(`💥 [${run.label}] Lỗi khi xử lý báo thức ${alarm.time}:`, e.message);
            }
        } // <-- 1. Đóng vòng lặp `for (const alarm of alarmsToCheck)`
    } // <-- 2. Đóng vòng lặp `for (const userId of userList)`
} // <-- 3. Đóng vòng lặp `for (const run of runs)`

    console.log("\n🏁 [CRON] Job kết thúc.\n");
} // Đóng hàm scheduled
}; // Đóng export default