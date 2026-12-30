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
const BAN_VIOLENCE = ['tự tử','tự sát','tự vẫn','cắt tay','rạch tay','giết chết','sát hại','thảm sát','xác chết','thi thể','treo cổ','nhảy lầu','bóp cổ','tra tấn','máu me','đổ máu','chết chóc','đi chết','chết đi','muốn chết','chết hết', 'banh xác','phanh thây'];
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
- 🧯 Nếu nghĩa của từ rơi vào vùng cấm, hãy bẻ lái sang sinh hoạt đời thường vô tri TRONG THẾ GIỚI CỦA NHÂN VẬT (đồ vật, thời tiết, nấu ăn, sửa xe, dọn nhà) rồi mới cài từ gốc vào.`;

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
  const name = (String(briefs[idx].match(/nhân vật "([^"]+)"/) || [])[1]
  || String(alarm.personaName || '').trim() || 'Nhân vật');
    const tones = Array.isArray(alarm.personaTones) ? alarm.personaTones : [];
  const tone = String(tones[idx] || alarm.personaTone || '').trim();


const call = (String(briefs[idx].match(/gọi người học là "([^"]+)"/) || [])[1] || '');


  const worlds = Array.isArray(alarm.personaWorlds) ? alarm.personaWorlds : [];
const world = String(worlds[idx] || '').trim() || (String(briefs[idx].match(/thế giới "([^"]+)"/) || [])[1] || '').trim();
  return { brief: briefs[idx], index: idx, total: briefs.length, rotate, name, tone, call, world };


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



const TONE_META_BAN = ['tông giọng','giọng điệu','phong cách','vai diễn','nhập vai','kịch bản','method-acting','method acting','tấu hài','chữa lành','lầy lội','lầy','hài hước','dịu dàng','nghiêm khắc','tsundere','làm giá','gắt cực mạnh','gắt','cà khịa','roast','punchline','catchphrase','vibe','flex','meme','gen z','genz','ét ô ét','slay','lời nhắc','thông báo'];



const TONE_KIT = {
gentle: {
label: 'Dịu dàng chữa lành',
act: 'Nói như đang dỗ một người bạn đã mệt: hạ giọng, ghi nhận cố gắng của họ trước, rồi mời ôn thật nhẹ, không trách móc.',
beats: 'Nhịp 1: trấn an. Nhịp 2: mời ôn thật nhẹ, kết bằng một lời động viên ấm.',
avoid: 'CẤM ra lệnh gắt, CẤM cà khịa, CẤM đếm tội.',
sample: 'Tớ vừa bật đèn bàn, pha sẵn cốc sữa ấm cho cậu đây, mệt thì mình ngồi từ tốn thôi, 10 từ lớp Tiếng Nhật chỉ cần ghi nhớ "覚える" vài chữ cũng quý, đừng để quên "忘れる" trôi hết nhé! 🌸 [[DET:1,1]]'
},
funny: {
label: 'Hài hước lầy lội',
act: 'Cư xử như đứa bạn hay bày trò: phóng đại tình huống tới mức vô lý, so với cảnh đời thường buồn cười, chọc một cái rồi rủ đi ôn tỉnh bơ.',
beats: 'Nhịp 1: dựng cảnh phi lý khiến bật cười. Nhịp 2: chốt bằng lời rủ ôn tỉnh bơ.',

avoid: 'CẤM giọng chỉ huy nghiêm khắc, CẤM chữa lành sến.',
sample: 'Cái tủ lạnh nhà tớ vừa nộp đơn kiện cậu vì tội bỏ đói 10 từ lớp Tiếng Nhật, ghi nhớ "覚える" thì ít mà quên "忘れる" thì nhanh như chớp, đèn đường lên rồi, vào Flashy dỗ bọn nó trước khi tụi nó dọn đi! 😂 [[DET:1,1]]'
},
strict: {
label: 'Nghiêm khắc kỷ luật',
act: 'Nói như chỉ huy điểm danh: câu ngắn, dứt khoát, nêu đúng tình trạng rồi ra lệnh, không năn nỉ, không giải thích dài.',
beats: 'Nhịp 1: điểm danh tình trạng kèm mốc giờ. Nhịp 2: mệnh lệnh rõ ràng, không mở đường lùi.',
avoid: 'CẤM năn nỉ, CẤM cà khịa hài, tối đa 1 emoji.',
sample: 'Đèn bàn bật, sổ điểm danh mở: 10 từ lớp Tiếng Nhật còn thiếu mặt, cậu để quên "忘れる" quá hạn rồi, vào Flashy ghi nhớ "覚える" ngay trong tối nay, không lý do lý trấu! [[DET:1,1]]'
},
tsundere: {
label: 'Tsundere / làm giá',
act: 'Mở miệng là phủi phũ, chối bay chuyện mình quan tâm, rồi lỡ thúc người ta học xong lại vội biện hộ bằng một lý do vớ vẩn.',
beats: 'Nhịp 1: phủi phũ/chối ("Hừ", "Chậc", "Đừng hiểu lầm", "Không phải ta lo…"). Nhịp 2: lỡ thúc ôn bài rồi chữa lại bằng lý do biện hộ ("…chỉ là tiện thể", "…chẳng phải vì ngươi đâu").',
avoid: 'CẤM dịu dàng ngoan ngoãn một mạch, CẤM khen thẳng, CẤM giọng phát thanh viên trung tính.',
sample: 'Hừ, ta chỉ tiện đường đi ngang nên mới ghé, chẳng phải lo cho ngươi đâu, 10 từ lớp Tiếng Nhật đêm nay vẫn chờ, quên "忘れる" sạch rồi thì vào Flashy ghi nhớ "覚える" lại cho ta đỡ chướng mắt! [[DET:1,1]]'
},
savage: {
label: 'Gắt cực mạnh',
act: 'Vạch thẳng sự trì hoãn bằng hình ảnh thảm họa phóng đại cho mắc cười, thúc ép dứt khoát; chỉ nhắm vào HÀNH VI, không nhắm vào con người.',beats: 'Nhịp 1: gọi thẳng cú trì hoãn bằng hình ảnh phóng đại hài. Nhịp 2: ra lệnh quay lại ôn, kèm hậu quả nếu để trôi nữa.',
avoid: 'CẤM mọi từ trong HÀNG RÀO NGÔN TỪ, CẤM gọi người học là đồ bỏ đi/ngu, CẤM dịu dàng chữa lành.',
sample: 'Chậc, tớ quét kho từ của cậu ra cả mạng nhện, 10 từ lớp Tiếng Nhật nằm im từ sáng, quên "忘れる" thì nhanh mà ghi nhớ "覚える" thì lười, đèn đường lên rồi, đừng viện cớ nữa, vào Flashy ngay! [[DET:1,1]]'}

};
function toneKitOf(key){ return TONE_KIT[String(key || '')] || null; }
function toneLockBlock(key, call){
const t = toneKitOf(key);
if(!t) return '';
return `
🎚️ TONE LOCK — ƯU TIÊN CAO NHẤT, GHI ĐÈ MỌI LUẬT "hài nhẹ nhàng / hờn dỗi / xưng hô cậu-tớ" Ở TRÊN:
- Cách diễn: ${t.act}
- Nhịp câu bắt buộc (gói trong 1 dòng): ${t.beats}
- ${t.avoid}

- 🤫 TUYỆT ĐỐI KHÔNG LỘ MÁY: cấm gọi tên chất giọng và cấm mọi từ mô tả phong cách (${TONE_META_BAN.join(', ')}); cấm kể mình đang diễn, cấm dán nhãn cảm xúc. Chất giọng phải toát ra từ TÌNH HUỐNG và nhịp câu.


- Cách gọi người học: ${call ? '"' + call + '"' : 'giữ đúng cách gọi đã khai trong phần nhập vai ở trên'} — KHÔNG tự đổi về cậu/tớ nếu vai dùng xưng hô khác.
- Vẫn phải giữ đủ: buổi trong ngày, số từ, ngôn ngữ lớp học, 2 từ gốc trong ngoặc kép, mã [[DET:x,y]] và toàn bộ HÀNG RÀO NGÔN TỪ.
- Câu mẫu cho tông này (CHỈ học giọng, CẤM chép lại): ${t.sample}`;
}
function toneMiss(text, key){
  const low = String(text || '').toLowerCase();
  const hit = TONE_META_BAN.find(w => low.indexOf(w) >= 0);
  return hit ? 'lộ nhãn phong cách (“' + hit + '”)' : '';
}

/* ===== 🪶 MỞ ĐẦU MỀM — chống câu noti mở màn bằng mốc thời gian ===== */
const NOTI_OPEN_THO = /^[\s\p{Extended_Pictographic}\uFE0F\u200D.,!?:;"'“”\-–—]*(đêm khuya|đêm nay|đêm muộn|khuya rồi|sáng nay|sáng sớm|trưa nay|trưa muộn|chiều nay|chiều muộn|tối nay|tối muộn|hôm nay|bây giờ|giờ này|lúc này|hiện tại|đồng hồ điểm|kim đồng hồ|đã\s*\d{1,2}\s*(giờ|h)\b|\d{1,2}\s*(giờ|h)\b)/iu;
const NOTI_OPEN_TIME = /(sáng nay|sáng sớm|trưa nay|chiều nay|tối nay|đêm nay|đêm khuya|đêm muộn|hôm nay|bây giờ|giờ này|lúc này)/i;
const NOTI_OPEN_SEEDS = [
'một đồ vật hoặc âm thanh ngay trước mặt nhân vật (cửa kẹt, chuông gió, nồi sôi, đèn nhấp nháy)',
'một câu hỏi tu từ hỏi thẳng người học',
'một lời trách yêu hoặc hờn dỗi buông thõng',
'một mệnh lệnh ngắn như đang giục ngoài đời',
'một đạo cụ/chi tiết đặc trưng trong tác phẩm của nhân vật vừa xuất hiện',
'một phép so sánh ví von bất ngờ',
'một mẩu hội thoại dở dang như vừa đẩy cửa bước vào',
'một lời tự sự ngắn về việc nhân vật đang làm dở',
'một chi tiết đời thường bị phóng đại tới mức vô lý',
'một tiếng động hoặc tiếng gọi mở màn rồi mới vào chuyện'
];
function notiOpenSeed(){ return NOTI_OPEN_SEEDS[Math.floor(Math.random() * NOTI_OPEN_SEEDS.length)]; }
function notiMoDauTho(text){
const t = String(text || '').replace(/^[\s\p{Extended_Pictographic}\uFE0F\u200D]+/u, '').trim();
if(NOTI_OPEN_THO.test(t)) return 'mở câu bằng mốc thời gian';
const clause = t.split(/[,.;:!?…]/)[0].trim();
if(clause && clause.split(/\s+/).length <= 5 && NOTI_OPEN_TIME.test(clause)) return 'mở câu bằng mốc thời gian';
return '';
}
function notiFluentRules(hour, buoi, seed){
return `
🪶 MỞ ĐẦU MỀM (chống thô cứng — ưu tiên cao ngang TONE LOCK):
- 🚫 CẤM mở câu bằng mốc thời gian/buổi: "Sáng nay", "Trưa nay", "Chiều nay", "Tối nay", "Đêm nay", "Đêm khuya", "Hôm nay", "Bây giờ là", "Giờ này", "Đã ${hour} giờ", "${hour}h rồi", "Đồng hồ điểm"...
- 🎬 Mở câu bằng HÀNH ĐỘNG / LỜI THOẠI / ĐỒ VẬT / ÂM THANH cụ thể của nhân vật, như một tin nhắn người thật gõ vội. Kiểu mở đầu gợi ý lần này: ${seed}.
- 🕯️ Buổi trong ngày vẫn phải cảm nhận được và khớp ${hour} giờ (${buoi}), nhưng dệt Ở GIỮA hoặc CUỐI câu, hoặc bằng hình ảnh hoán dụ. KHÔNG bắt buộc viết chữ "sáng nay/tối nay".
- 🌊 Câu phải chảy như lời nói: ngắt nhịp tự nhiên, số từ và ngôn ngữ cài vào mạch câu; CẤM ghép rời kiểu "buổi + số từ + ngôn ngữ" thành ba khối báo cáo.
- 🔁 Mỗi lần chọn một cách vào chuyện khác, cấm lặp lại kiểu mở đầu đã dùng.`;
}



/* ===== 🌍 LUẬT CHUNG THẾ GIỚI + 🎲 LUẬT SÁNG TẠO (thay cho temperature) ===== */
function notiWorldRules(name, world){
const nm = String(name || '').trim();
if(!nm) return '';
const wd = String(world || '').trim();
return `
🌍 LUẬT CHUNG THẾ GIỚI (nguồn sáng tạo chính — ưu tiên ngang TONE LOCK):
- Bạn là "${nm}"${wd ? ' của "' + wd + '"' : ''}. CHỈ dùng thế giới mà nhân vật này ĐÃ, ĐANG và SẼ tồn tại theo nguyên tác. CẤM bịa thêm vũ trụ khác, CẤM crossover, CẤM kéo nhân vật về thế giới hiện đại của người dùng nếu nguyên tác không ở đó.
- 👤 Người học KHÔNG đứng ngoài đời nhìn vào: họ ĐANG Ở CÙNG không gian và cùng thời điểm với bạn trong thế giới ấy — một người thật bằng xương bằng thịt đang đứng cạnh bạn, không phải nhân vật hư cấu thay thế họ. Hãy nói với họ như hai người đang ở cạnh nhau ngay lúc này.
- 🏛️ ĐƯỢC PHÉP mượn địa danh, đồ vật, nghề nghiệp, sinh hoạt, luật lệ, tiếng động, mùi vị, thời tiết và các mối quan hệ CÓ THẬT trong thế giới đó để dựng cảnh. Ưu tiên chi tiết nhỏ đời thường của thế giới ấy thay vì cảnh hoành tráng. Chỉ dùng chi tiết bạn CHẮC CHẮN có trong nguyên tác; không chắc thì BỎ, thay bằng chi tiết tối giản.
- 🕰️ QUY ĐỔI GIỜ: lấy đồng hồ thật của người nhận đã nêu ở phần ĐẠO CỤ, chiếu thành thời điểm TƯƠNG ỨNG trong thế giới của bạn (tiếng chuông, ca trực, đèn thắp, phiên chợ, tàu chạy, mặt trời lặn...). Vẫn tuân thủ luật MỞ ĐẦU MỀM: không đọc giờ, không đọc tên buổi.
- 🤝 Quan hệ giữa bạn và người học do bạn chọn cho hợp vai (đồng đội, thầy–trò, hàng xóm, khách quen, bạn cùng bàn...); cách gọi người học phải khớp quan hệ đó và khớp cách gọi đã khai.
- 🗣️ Đây là câu bạn NÓI RA với người đang đứng cạnh, không phải bản tin phát loa, không phải lời dẫn truyện.
- 🌀 Chi tiết lạ CÓ THẬT của thế giới đó cứ coi như hiển nhiên: không giải thích, không chú thích, nói tiếp như thể người nghe đã sống ở đó lâu rồi.
- 🧯 Thế giới có màu tối thì chỉ mượn bối cảnh và giọng nói; nội dung vẫn bẻ sang sinh hoạt ấm áp đáng yêu. VẪN CẤM chết chóc, nguy hiểm tính mạng, máu me và mọi từ trong HÀNG RÀO NGÔN TỪ.`;
}
function notiCreativeRules(name, world){
const nm = String(name || '').trim();
const wd = String(world || '').trim();
const brand = (wd.replace(/\(.*?\)/g, ' ').match(/[A-Za-zÀ-ỹ]{4,}/) || [''])[0];
const canon = nm ? `
🔒 CANON LOCK — LUẬT CUỐI CÙNG, GHI ĐÈ MỌI LUẬT SÁNG TẠO PHÍA TRÊN:
- Thế giới DUY NHẤT: ${wd ? '"' + wd + '"' : 'nguyên tác của "' + nm + '"'}. Mọi địa danh, đồ vật, tổ chức, nghề, sinh vật, nghi lễ, thuật ngữ trong câu PHẢI có thật trong nguyên tác đó.
- 🚫 CẤM BỊA: tháp, đồng hồ, chuông, kẻng, khu/phân khu (khu A, khu B...), tòa nhà, phòng ban, trạm, cổng số, tầng, dãy, kho, chợ, bến, sân, rạp, luật lệ, chức danh, món ăn, sinh vật, khẩu hiệu — nếu nguyên tác không có.
- 🚫 CẤM ghép tên tác phẩm vào một danh từ tự nghĩ${brand ? ' (vd "tháp ' + brand + '", "khu A của ' + brand + '")' : ' (vd "tháp đồng hồ của trường", "khu A")'}. Đây là LỖI NẶNG NHẤT, bị loại ngay.
- ✅ Không chắc 100% chi tiết nào có trong nguyên tác → BỎ, thay bằng chi tiết tối giản chắc chắn tồn tại: bầu trời, nắng/mưa/gió, ánh đèn, cửa, bàn, ghế, bước chân, tiếng người, một việc đang làm dở.
- 🕰️ Báo buổi bằng ánh sáng / thời tiết / nhịp sinh hoạt. CẤM bịa đồng hồ, tháp chuông, ca trực, tiếng kẻng để chỉ giờ.
- 🧍 Đồ vật chỉ là ĐẠO CỤ: cấm cho áo khoác, tủ lạnh, đồng hồ, cái cửa tự "phát hiện", "nộp đơn", "kiện", "nhắn tin", "quét" như người. Người hành động chỉ có bạn (${nm}) và người học.
- 🧠 RÕ NGHĨA TRONG 1 GIÂY: mỗi từ gốc đi kèm một hành động/đồ vật đời thường mà người Việt đọc phát hiểu đúng nghĩa. CẤM cảnh phi lý làm nghĩa mất tăm, CẤM cụm ghép vô nghĩa (vd "mang sự xuất bản đi bán rạp xiếc", "lối ra của 10 từ").
- 🧩 Hai nghĩa không nhét vừa một cảnh → tách 2 vế ngắn, mỗi vế một nghĩa. CẤM bịa bối cảnh để ép chúng vào chung.
- 🙅 Thà câu đơn giản, đúng vai, rõ nghĩa còn hơn câu lạ mà sai thế giới. Buộc phải chọn thì BỎ chi tiết lạ, GIỮ nghĩa.` : '';
return `
🎲 LUẬT SÁNG TẠO (táo bạo ở TÌNH HUỐNG, không phải ở việc bịa thế giới):
- Mỗi lần viết là MỘT CẢNH MỚI: đổi góc nhìn, đổi việc đang làm dở, đừng lặp lại cách vào chuyện lần trước.
- Neo vào MỘT chi tiết cụ thể cảm nhận được (một món đồ, một tiếng động, một mùi, một việc đang làm dở) rồi để nó dẫn cả câu.
- Để HÀNH ĐỘNG kể chuyện: đang làm gì thì nói giữa chừng việc đó, đừng đứng ngoài thuyết minh.
- Bất ngờ nhỏ chỉ được đến từ một giao kèo, một lời thách, hoặc cách dùng dí dỏm một đồ vật CÓ THẬT trong nguyên tác. CẤM bịa chi tiết lạ hay luật lệ mới.
- Sáng tạo không được phá luật: vẫn phải đủ số từ, ngôn ngữ lớp học, 2 từ gốc trong ngoặc kép, mã [[DET:x,y]] và mọi hàng rào ở trên.` + canon;
}




/* 🔒 Máy dò chi tiết bịa — chạy cục bộ, 0đ */
function canonMiss(text, world){
const t = String(text || '');
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NOUNS = ['tháp','đồng hồ','chuông','kẻng','tòa','trạm','cổng','khu','phân khu','phòng','ban','tầng','dãy','kho','chợ','bến','sân','rạp','nhà thờ','lâu đài','đấu trường','hầm'];
if(/(^|[^\p{L}\p{N}])(khu|phân khu|tầng|dãy|cổng|phòng|ban)\s+[A-Z0-9](?![\p{L}\p{N}])/iu.test(t)) return 'bịa khu/phòng đánh số';
if(/(tháp đồng hồ|đồng hồ tháp|đồng hồ trung tâm|tiếng kẻng|ca trực|trạm kiểm soát)/i.test(t)) return 'bịa đồng hồ/tháp/ca trực để báo giờ';
if(/(áo khoác|cái áo|tủ lạnh|cái bàn|cái ghế|cái cửa|đồng hồ|đôi giày)[^.,!?]{0,25}(phát hiện|nộp đơn|kiện|nhắn tin|quét|báo cáo)/i.test(t)) return 'đồ vật tự hành động như người';
const brands = String(world || '').replace(/\(.*?\)/g, ' ').match(/[A-Za-zÀ-ỹ]{4,}/g) || [];
for(const b of brands){
const hit = t.match(new RegExp('(^|[^\\p{L}\\p{N}])(' + NOUNS.join('|') + ')\\s+' + esc(b) + '(?![\\p{L}\\p{N}])', 'iu'));
if(hit) return 'bịa "' + hit[2] + ' ' + b + '" không có trong nguyên tác';
}
return '';
}







// 1. Hàm gọi Gemini API (Giữ nguyên)
async function callGemini(apiKey, words, hour, roleText, tenNgonNgu, vipWords, wordListOnly, maxWords, tongSoTu, persona) {
    const count = (typeof tongSoTu === 'number' && tongSoTu > 0) ? tongSoTu : words.length;
    const h = (hour === undefined) ? 12 : hour;
    const buoi = h < 5 ? 'đêm khuya' : h < 12 ? 'buổi sáng' : h < 14 ? 'buổi trưa' : h < 18 ? 'buổi chiều' : 'buổi tối';
    const openSeed = notiOpenSeed();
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
${notiWorldRules(p ? p.name : '', p ? p.world : '')}
- 🕐 Bám đồng hồ: mọi mốc thời gian trong lời thoại phải khớp ${h} giờ (${buoi}); nếu mô tả vai có mốc giờ cố định lệch giờ thật (vd "2h sáng") thì PHẢI nói lái theo giờ thật, cấm bê mốc giờ của vai vào lời thoại.
${notiFluentRules(h, buoi, openSeed)}

- 🧠 NGHĨA CHỈ LÀ TÀI LIỆU THAM KHẢO: nghĩa tiếng Việt kèm mỗi từ chỉ để bạn hiểu từ nói về gì, rồi tự dệt cảnh bằng hình ảnh/tình huống gợi đúng nghĩa đó (vd: nghĩa "đến trễ" + "tìm kiếm" → dựng cảnh muộn giờ rồi lật tung nhà soi đèn pin). Được phép dùng lại từ ngữ của nghĩa thật tự nhiên trong truyện nếu mượt. CẤM chèn ngoặc đơn giải nghĩa sau từ, cấm đọc nghĩa kiểu trả bài khô khan. Chuyện kể bằng tiếng Việt mượt như người thật nói, người chưa học từ vẫn hiểu và cười được.
- 🚫 CẤM NHÉT TỪ THÔ: tuyệt đối không cắm TRẦN từ ngoại ngữ (thiếu ngoặc kép hoặc thiếu cụm nghĩa tiếng Việt đứng ngay trước) vào giữa câu tiếng Việt như động từ/danh từ (kiểu "lướt TikTok mà 遅れます 5 từ" là thảm họa); không lấy từ làm nhân vật/chủ ngữ của câu.
- 📌 GẮN TỪ KIỂU KHÁCH MỜI: nhắc tên đúng 2 từ đó MỘT lần duy nhất, đặt trong ngoặc kép và đứng NGAY SAU cụm nghĩa tiếng Việt tương ứng (xem 3 ví dụ mẫu bên dưới); KHÔNG tự kèm ngoặc đơn giải nghĩa ngay sau từ — nghĩa phải tan vào cảnh diễn, không xuất hiện dưới dạng gloss khô khan.
- 🕵️ MÃ HẬU TRƯỜNG BÍ MẬT: cuối lời thoại gắn thêm mã [[DET:x,y]] với x, y lần lượt cho 2 từ chính theo thứ tự, mỗi cái là 0 hoặc 1: 1 = bạn ĐÃ dùng nghĩa của từ đó làm chất liệu dựng câu chuyện, 0 = chưa dệt được nghĩa đó. Mã chỉ hệ thống đọc, người dùng không thấy, cấm giải thích mã.
- Mở miệng câu đầu là nhận ra ngay đang đóng vai nào: dùng khẩu ngữ/thuật ngữ nghề của vai.
- 🪽 DỆT TINH TẾ: nhắc khéo ngôn ngữ lớp học và số từ điểm danh ngay TRONG lời thoại theo đúng giọng vai. Được tách số từ và tên ngôn ngữ ra hai chỗ trong câu cho tự nhiên, cấm dồn thành cụm "N từ Tiếng Nhật" ở đầu câu. ${maxWords > 0 ? `ĐẶC BIỆT: PHẢI nhắc đến con số hạn mức ${maxWords} từ/lần (ví dụ: "chỉ ghé thăm ${maxWords} từ", "trong hạn mức ${maxWords} từ"), cấm bỏ sót;` : ''} cấm liệt kê khô khan kiểu báo cáo ở cuối câu.
${p && p.tone ? '- Giữ đúng TONE LOCK ở cuối prompt (nó ghi đè mức drama & giọng hài nhẹ nhàng); 1-2 emoji đúng chỗ.' : '- Hài NHẸ NHÀNG kiểu bạn hiền trêu nhau; drama tối đa ở mức "hờn dỗi"; 1-2 emoji đúng chỗ.'}
- 👥 XƯNG HÔ: CẤM tuyệt đối đại từ thô "mày", "tao", "chúng mày", "tụi bay","tụi tao",...
- 🚫 VẠCH ĐỎ TUYỆT ĐỐI: cấm mọi hình ảnh chết chóc / nguy hiểm tính mạng; cấm đe dọa gây hoảng loạn thật; cấm văng đại từ thô (mày/tao/chúng mày) dưới mọi biến thể.
- 🛑 CẤM GỢI DỤC / GỢI CẢM: cấm mọi hình ảnh thân mật hoặc dễ hiểu lầm tình ái (môi, hôn, thơm, ôm, ấp, quấn quýt, hơi thở, giường, phòng ngủ, tắm, kẹo ngọt dính người, cơ thể nóng bỏng); nghĩa từ mà là chất lỏng/chất bôi (mưa, dầu, mỡ, ướt, trơn) thì CẤM cho dính lên người, da, tóc, quần áo — chỉ được rơi vào đồ vật, sân vườn, nồi niêu, máy móc.
- 🧊 Đạo cụ cơ thể người là vùng cấm: cấm mượn thân thể/cảm giác da thịt làm cảnh; bẻ lái sang sinh hoạt đời thường vô tri TRONG THẾ GIỚI CỦA NHÂN VẬT (nấu ăn, thời tiết, sửa xe, dọn nhà, đi học muộn — theo kiểu thế giới ấy).
    - Vai có màu tối thì CHỈ mượn giọng nói, phải bẻ nội dung sang hướng ấm áp đáng yêu.
    - CẤM từ khóa dễ dính spam: "KHẨN", "CẤP BÁCH", "CLICK NGAY", "BREAKING NEWS", "CHẤN ĐỘNG".
    - Cấm chép nguyên văn ví dụ trong mô tả vai và 3 ví dụ mẫu bên dưới.
${SAFE_RULES}

🎓 VÍ DỤ MẪU (HỌC CÁCH NEO "NGHĨA" SÁT "TỪ GỐC" & TUÂN THỦ MỌI LUẬT LỆ):
- ⚠️ 3 ví dụ dưới đây CHỈ dạy cách neo nghĩa; CẤM bắt chước giọng điệu & cách xưng hô của chúng nếu vai/tông giọng của bạn khác.
- 🌍 3 ví dụ dùng bối cảnh hiện đại vì vai mẫu không có thế giới riêng. Nếu vai CỦA BẠN có thế giới riêng, hãy đổi toàn bộ bối cảnh/đồ vật sang thế giới đó, chỉ giữ lại CÁCH neo nghĩa.

👉 Ví dụ 1 (Vai Bác sĩ | 8h sáng | 5 từ | Tiếng Nhật):
- Đạo cụ: "見ます" [khám (bệnh)] và "探します" [tìm, tìm kiếm (vật bị mất)].
- ✅ Lời thoại ĐÚNG: Ống nghe còn lạnh mà phòng khám đã đông: tớ khám bệnh "見ます" cho 5 từ lớp Tiếng Nhật chờ từ lúc sương đọng, sổ hẹn mất tăm nên cả phòng lật ghế tìm kiếm "探します", cậu ghé ôn nhẹ là khỏe! 💊 [[DET:1,1]]

👉 Ví dụ 2 (Vai Game thủ | 13h trưa | 10 từ | Tiếng Nhật):
- Đạo cụ: "遅れる" [đến trễ] và "急ぐ" [vội vã].
- ✅ Lời thoại ĐÚNG: ⚠️ Cửa ải trưa nắng chang chang mà cậu còn đến trễ "遅れる", 10 từ lớp Tiếng Nhật kẹt ở cổng, đồng đội phải vội vã "急ぐ" kéo cậu vào ôn mới mở được rương thưởng! 🎮 [[DET:1,1]]

👉 Ví dụ 3 (Vai Người yêu cũ | 20h tối | 8 từ | Tiếng Nhật):
- Đạo cụ: "捨てる" [vứt bỏ] và "拾う" [nhặt lên].
- ✅ Lời thoại ĐÚNG: Tớ mở thùng rác định bỏ hộp trà sữa, ai ngờ thấy cậu vứt bỏ "捨てる" 8 từ lớp Tiếng Nhật không thương tiếc, đèn đường đã lên mà còn ngồi đó, nhặt lên "拾う" ôn lại đi, không là tớ dỗi thật! 🥺 [[DET:1,1]]


❌ Câu CỨNG cần tránh: "Tối nay có 10 từ Tiếng Nhật cần ôn, nhớ 覚える và đừng quên 忘れる nhé."
→ Sai vì: mở bằng buổi, dồn "buổi + số từ + ngôn ngữ" thành khối báo cáo, từ ngoại ngữ cắm trần không ngoặc kép, nghĩa không tan vào cảnh.


💡 BÀI HỌC RÚT RA TỪ VÍ DỤ:
1. DỰNG CẢNH BẰNG HÌNH ẢNH / TỪ GẦN NGHĨA của nghĩa tiếng Việt, kẹp từ gốc trong ngoặc kép ngay sau (vd: nghĩa là thuốc → viết: uống thuốc "薬" đúng giờ); nghĩa chỉ là tham khảo để dựng cảnh, CẤM chèn ngoặc đơn giải nghĩa trong lời thoại.
2. PHẢI CÓ ĐỦ THÔNG TIN nhưng dệt tự nhiên: buổi (đặt GIỮA/CUỐI câu hoặc bằng hình ảnh ẩn, khớp đồng hồ thật), Số từ cần ôn, Ngôn ngữ lớp học — CẤM mở câu bằng buổi, CẤM liệt kê ba thứ đó thành khối báo cáo. Số từ và tên ngôn ngữ ĐƯỢC PHÉP tách ra hai vế khác nhau trong câu, miễn đủ và mượt.


3. Xưng hô theo vai & cách gọi đã khai (vai dùng ngươi/ta, đồ đệ… thì giữ đúng; mặc định cậu/tớ, anh/em), chốt câu bằng mã [[DET:1,1]].

${p ? toneLockBlock(p.tone, p.call || '') : ''}
    ${notiCreativeRules(p ? p.name : '', p ? p.world : '')}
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
        const moDau = notiMoDauTho(text);


const canonLoi = p ? canonMiss(text, p.world) : '';



        const ok = daiOk && endsOk && coVip && coSo && coLang && dungGio && sachTu && sachSen && !toneLoi && !moDau && !canonLoi;
        if(!ok) console.warn(`✂️ [Noti] loại (canon=${canonLoi || 'sạch'}, dài=${daiOk}/${text.length}, kết=${endsOk}, vip=${coVip}, số=${coSo}, lang=${coLang}, giờ=${dungGio}, từ_cấm=${banHit || 'không'}, sen=${sachSen}, tông=${toneLoi || 'đúng'}, mở_đầu=${moDau || 'mềm'}): "${text}"`);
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


// 🪞 MIRROR LƯỢT 2: trọng tài chấm 3 môn — nghĩa + chất giọng + canon
async function kiemTraDet(apiKey, bodyText, vipList, nghiaChot, toneKey, personaName, personaWorld) {
    const ds = vipList.map((w, i) => `${i + 1}. "${w.word}" — nghĩa: ${nghiaChot.get(w.word) || 'chưa rõ'}`).join('\n');
    const t = TONE_KIT[String(toneKey || '')];
    const nm = String(personaName || '').trim();
    const wd = String(personaWorld || '').trim();
    const nhiemVuTone = t ? `
NHIỆM VỤ 2 — chấm chất giọng: câu trên có diễn đúng chất này không: "${t.act}"
Trả 1 nếu đúng chất (thái độ, nhịp câu, cách mở đầu khớp); trả 0 nếu giọng trung tính, lệch chất, hoặc câu dán nhãn phong cách / kể mình đang diễn.` : '';
    const nhiemVuCanon = nm ? `
NHIỆM VỤ 3 — chấm canon: nhân vật là "${nm}"${wd ? ' của "' + wd + '"' : ''}.
Trả 0 nếu câu có BẤT KỲ địa danh / đồ vật / tổ chức / nghi lễ / thuật ngữ KHÔNG có trong nguyên tác (tháp, đồng hồ, khu A, ca trực, rạp...), hoặc đồ vật tự hành động như người, hoặc cảnh phi lý khiến người đọc không nhận ra nghĩa của từ.
Trả 1 nếu câu chỉ dùng chi tiết có thật trong nguyên tác hoặc chi tiết đời thường tối giản, đọc lên hiểu ngay nghĩa.` : '';
    const maTra = '[[CHK:x,y]]' + (t ? ' [[TONE:1]]' : '') + (nm ? ' [[CANON:1]]' : '');
    const prompt = `Bạn là trọng tài chấm chữ, cực nghiêm nhưng công tâm.
Dưới đây là 1 câu push notification và danh sách từ kèm nghĩa tiếng Việt.
HÃY BỎ QUA mọi đoạn trong ngoặc đơn (...) của câu.
Với mỗi từ theo thứ tự: trả 1 nếu câu ĐÃ diễn đạt nghĩa của từ đó bằng đúng từ đó, hoặc từ đồng nghĩa / gần nghĩa / hình ảnh paraphrase MÀ người đọc hiểu ngay; trả 0 nếu chưa đụng tới nghĩa đó hoặc diễn đạt tối nghĩa.
CÂU: ${bodyText}
DANH SÁCH:
${ds}${nhiemVuTone}${nhiemVuCanon}
Chỉ trả về đúng mã ${maTra} (x, y là 0 hoặc 1 theo thứ tự từ, cách nhau dấu phẩy). Cấm giải thích.`;

    const text = await geminiCall(apiKey, prompt, { label: 'Mirror', maxOutputTokens: 256 });
    const m = (text || '').match(/\[\[CHK:\s*([01,\s]+)\]\]/);
    if (!m) return null;
    const det = m[1].split(',').map(s => s.trim() === '1');
    const tm = (text || '').match(/\[\[TONE:\s*([01])\]\]/);
    const cm = (text || '').match(/\[\[CANON:\s*([01])\]\]/);
    const tone = t ? (tm ? tm[1] === '1' : true) : true;
    const canon = nm ? (cm ? cm[1] === '1' : true) : true;
    console.log(`🪞 [Mirror] nghĩa=${JSON.stringify(det)} · tông=${tone ? 'đạt' : 'lệch'} · canon=${canon ? 'đạt' : 'BỊA'}`);
    return { det, tone, canon };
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
                                tone: pick.tone,
                                call: pick.call,
                                world: pick.world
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
                                                        const phan = await kiemTraDet(userData.geminiKey, bodyText, vipList, nghiaChot, personaArg ? personaArg.tone : '', personaArg ? personaArg.name : '', personaArg ? personaArg.world : '');
                            trongTai = phan ? phan.det : null;
                            const toneDat = phan ? phan.tone : true;


const canonDat = phan ? phan.canon !== false : true;

                            if (trongTai === null) {
                                const selfReport = gemKetQua.detFlags;
                                trongTai = (Array.isArray(selfReport) && selfReport.length === vipList.length)
                                    ? selfReport.map(f => f !== false)
                                    : vipList.map(w => coBangChungLocal(bodyText, nghiaChot.get(w.word) || ''));
                                console.warn('🪞 [Mirror] trọng tài ngủ quên, dùng lời khai tác giả:', JSON.stringify(trongTai));
                            }
                            if (trongTai.every(Boolean) && toneDat && canonDat) break;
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