  const $ = id => document.getElementById(id);
  let tasks = [];
  try { tasks = JSON.parse(localStorage.getItem("tasks")) || []; } catch (e) {}
  let filter = "未完了";
  let editing = null;   // 編集中のタスク
  let removed = null;   // 直前に削除したタスク
  let selected = "";    // カレンダーで選んだ日
  let view = new Date(); view.setDate(1);   // 表示中の月

  // 今日の日付（YYYY-MM-DD）
  const today = () => new Date().toLocaleDateString("sv-SE");

  const filters = {
    "未完了": t => !t.done,
    "今日まで": t => !t.done && t.due && t.due <= today(),
    "完了": t => t.done,
    "すべて": t => true
  };

  function save() {
    stamp();
    try { localStorage.setItem("tasks", JSON.stringify(tasks)); } catch (e) {}
    cloud();
    syncSoon();
  }

  function button(label, onclick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = onclick;
    return b;
  }

  // 次の期限を計算する。毎月は元の日を保ち、月末を超える場合は月末にする
  function nextDate(task) {
    const [y, m, d] = task.due.split("-").map(Number);
    let date;
    if (task.repeat === "毎月") {
      const last = new Date(y, m + 1, 0).getDate();
      date = new Date(y, m, Math.min(task.day || d, last));
    } else {
      date = new Date(y, m - 1, d + (task.repeat === "毎週" ? 7 : 1));
    }
    return date.toLocaleDateString("sv-SE");
  }

  // 育つ段階：[必要な完了数, 絵, 名前]
  const STAGES = [[0, "🌰", "たね"], [3, "🌱", "め"], [7, "🌿", "わかば"], [15, "🪴", "なえ"], [30, "🌳", "き"], [50, "🌸", "まんかい"]];

  function renderGarden() {
    const done = tasks.filter(t => t.done).length;
    const i = STAGES.findLastIndex(s => done >= s[0]);
    const [from, icon, name] = STAGES[i], next = STAGES[i + 1];
    // 段階が上がったときだけ、はねる動きをつける
    const old = $("plant").dataset.stage;
    const grew = old && old !== String(i);
    if (old !== String(i)) {
      $("plant").dataset.stage = i;
      // Blenderで作った画像を表示。ないときは絵文字
      const img = new Image();
      img.alt = name;
      img.width = 150;
      img.onerror = () => img.replaceWith(icon);
      img.src = `plant-${i + 1}.png`;
      $("plant").replaceChildren(img);
    }
    if (grew) $("plant").animate([{ scale: 1 }, { scale: 1.6 }, { scale: 1 }], 700);
    $("stage").textContent = `${name}（完了 ${done}件）`;
    $("growth").max = next ? next[0] - from : 1;
    $("growth").value = next ? done - from : 1;
    $("nextStage").textContent = next ? `あと${next[0] - done}件で育ちます` : "満開になりました！";
  }

  function renderCalendar() {
    const y = view.getFullYear(), m = view.getMonth();
    $("title").textContent = `${y}年${m + 1}月`;
    const cells = [..."日月火水木金土"].map(w => {
      const b = document.createElement("b");
      b.textContent = w;
      return b;
    });
    // 1日の曜日まで空白を入れる
    for (let i = 0; i < new Date(y, m, 1).getDay(); i++) cells.push(document.createElement("span"));
    const last = new Date(y, m + 1, 0).getDate();
    for (let d = 1; d <= last; d++) {
      const date = new Date(y, m, d).toLocaleDateString("sv-SE");
      const n = tasks.filter(t => t.due === date && !t.done).length;
      const b = button("", () => {
        selected = selected === date ? "" : date;
        if (!editing) $("due").value = selected;
        render();
      });
      b.append(d, document.createElement("br"), n ? `${n}件` : "");
      if (date === today()) b.classList.add("today");
      if (date === selected) b.classList.add("on");
      cells.push(b);
    }
    $("cal").replaceChildren(...cells);
  }

  function render() {
    renderCalendar();
    renderGarden();
    // 今日が期限と、期限切れのタスクを知らせる
    const now = tasks.filter(t => !t.done && t.due === today());
    const late = tasks.filter(t => !t.done && t.due && t.due < today());
    $("notice").hidden = !now.length && !late.length;
    $("notice").textContent = [
      late.length ? `⚠ 期限切れ ${late.length}件` : "",
      now.length ? `今日やること ${now.length}件：${now.map(t => t.text).join("、")}` : ""
    ].filter(Boolean).join("\n");
    $("heading").textContent = selected ? `${selected} のタスク` : `${filter}のタスク`;
    $("filters").replaceChildren(...Object.keys(filters).map(name => {
      const b = button(name, () => { filter = name; selected = ""; if (!editing) $("due").value = ""; render(); });
      if (name === filter && !selected) b.className = "on";
      return b;
    }));

    // 検索中は、すべてのタスクから探す
    const q = $("search").value.trim().toLowerCase();
    if (q) $("heading").textContent = "検索結果";
    // 期限が近い順、同じなら優先度が高い順
    const shown = tasks.filter(q ? t => t.text.toLowerCase().includes(q) : selected ? t => t.due === selected : filters[filter]).filter(t => !$("catFilter").value || t.cat === $("catFilter").value).sort((a, b) =>
      (a.due || "9999").localeCompare(b.due || "9999") || (a.pri || 2) - (b.pri || 2));

    $("list").replaceChildren(...shown.map(task => {
      const li = document.createElement("li");
      li.dataset.pri = task.pri || 2;
      if (task.done) li.className = "done";
      else if (task.due && task.due < today()) li.className = "late";

      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = !!task.done;
      check.onchange = () => {
        task.done = check.checked;
        // 繰り返しタスクは、初めて完了したときに次の回を追加する
        if (task.done && task.repeat && task.due && !task.spawned) {
          task.spawned = true;
          tasks.push({ ...task, due: nextDate(task), done: false, spawned: false, id: undefined });
        }
        save(); render();
      };

      const body = document.createElement("div");
      body.textContent = task.text;
      const info = document.createElement("small");
      info.textContent = "優先度 " + ["高", "中", "低"][(task.pri || 2) - 1]
        + (task.due ? "　期限 " + task.due : "")
        + (task.repeat ? "　" + task.repeat : "")
        + (task.cat ? "　【" + task.cat + "】" : "")
        + (li.className === "late" ? "（期限切れ）" : "");
      body.append(info);

      const edit = button("編集", () => {
        editing = task;
        $("text").value = task.text;
        $("due").value = task.due || "";
        $("pri").value = task.pri || 2;
        $("repeat").value = task.repeat || "";
        $("cat").value = task.cat || "";
        $("submit").textContent = "保存";
        $("text").focus();
      });
      const del = button("削除", () => {
        removed = task;
        tasks = tasks.filter(t => t !== task);
        if (editing === task) reset();
        $("undo").hidden = false;
        save(); render();
      });

      li.append(check, body, edit, del);
      return li;
    }));

    $("count").textContent = `残り ${tasks.filter(t => !t.done).length} 件`;
  }

  function reset() {
    editing = null;
    $("form").reset();
    $("submit").textContent = "追加";
    $("due").value = selected;
  }

  $("form").onsubmit = e => {
    e.preventDefault();
    const data = { text: $("text").value.trim(), due: $("due").value, pri: Number($("pri").value), repeat: $("repeat").value, cat: $("cat").value };
    // 繰り返しには期限が必要なので、空なら今日にする
    if (data.repeat && !data.due) data.due = today();
    data.day = data.due ? Number(data.due.slice(8)) : 0;
    if (!data.text) return;
    if (editing) Object.assign(editing, data);
    else tasks.push({ ...data, done: false });
    reset(); save(); render();
  };

  $("undo").querySelector("button").onclick = () => {
    if (removed) tasks.push(removed);
    removed = null;
    $("undo").hidden = true;
    save(); render();
  };

  $("search").oninput = render;
  $("notice").onclick = () => {
    filter = "今日まで"; selected = ""; $("search").value = ""; $("catFilter").value = "";
    render();
  };
  $("catFilter").onchange = render;
  $("prev").onclick = () => { view.setMonth(view.getMonth() - 1); render(); };
  $("next").onclick = () => { view.setMonth(view.getMonth() + 1); render(); };

  // 選んだ背景を保存して、次回も使う
  try { $("bg").value = localStorage.getItem("bg") || "若葉"; } catch (e) {}
  document.body.dataset.bg = $("bg").value;
  $("bg").onchange = () => {
    document.body.dataset.bg = $("bg").value;
    try { localStorage.setItem("bg", $("bg").value); } catch (e) {}
  };

  // タスクをJSONファイルとしてダウンロードする
  $("export").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(tasks, null, 2)], { type: "application/json" }));
    a.download = `タスク帳_${today()}.json`;
    a.click();
  };

  $("import").onclick = () => $("file").click();
  $("file").onchange = async () => {
    const file = $("file").files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      // タスク帳の形式かどうかを確認する
      if (!Array.isArray(data) || !data.every(t => t && typeof t.text === "string")) throw new Error();
      if (confirm(`今のタスク${tasks.length}件を、ファイルの${data.length}件に置き換えますか？`)) {
        tasks = data;
        removed = null;
        $("undo").hidden = true;
        reset(); save(); render();
      }
    } catch (e) {
      alert("読み込めませんでした。タスク帳で保存したファイルを選んでください。");
    }
    $("file").value = "";   // 同じファイルをもう一度選べるようにする
  };

  // 期限のある未完了タスクを、カレンダー用の .ics ファイルにする
  $("ics").onclick = () => {
    const targets = tasks.filter(t => !t.done && t.due);
    if (!targets.length) return alert("期限のある未完了タスクがありません。");
    const day = d => d.replaceAll("-", "");
    const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//task-app//JA"];
    for (const t of targets) {
      t.id = t.id || Date.now().toString(36) + Math.random().toString(36).slice(2);
      const end = new Date(t.due + "T00:00");
      end.setDate(end.getDate() + 1);
      lines.push("BEGIN:VEVENT", `UID:${t.id}@task-app`, `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${day(t.due)}`,
        `DTEND;VALUE=DATE:${day(end.toLocaleDateString("sv-SE"))}`,
        "SUMMARY:" + t.text.replace(/[\\;,]/g, "\\$&"),
        "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    save();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar" }));
    a.download = "tasks.ics";
    a.click();
  };

  // ---- 端末間の同期（Googleドライブのアプリ専用領域） ----
  const SCOPES = ["https://www.googleapis.com/auth/calendar.events"];
  const load = key => JSON.parse(localStorage.getItem(key)) || {};
  const keep = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const content = ({ updated, ...rest }) => JSON.stringify(rest);
  const snapshot = () => keep("snap", Object.fromEntries(tasks.map(t => [t.id, content(t)])));

  // 変更した時刻と、削除した記録を残す
  function stamp() {
    const snap = load("snap"), deleted = load("deleted"), now = Date.now();
    for (const t of tasks) {
      t.id = t.id || now.toString(36) + Math.random().toString(36).slice(2);
      if (snap[t.id] !== content(t)) t.updated = now;
      delete deleted[t.id];
      delete snap[t.id];
    }
    for (const id in snap) deleted[id] = now;
    keep("deleted", deleted);
    snapshot();
  }

  // ほかの端末の内容と、この端末の内容をまとめる（新しい方を優先）
  function merge(remote) {
    const deleted = load("deleted");
    for (const [id, time] of Object.entries(remote.deleted || {})) deleted[id] = Math.max(time, deleted[id] || 0);
    const all = new Map(tasks.map(t => [t.id, t]));
    for (const r of remote.tasks || []) {
      const mine = all.get(r.id);
      if (!mine) all.set(r.id, r);
      else if ((r.updated || 0) > (mine.updated || 0)) Object.assign(mine, r);
    }
    tasks = [...all.values()].filter(t => !(deleted[t.id] >= (t.updated || 0)));
    keep("deleted", deleted);
    keep("gmap", { ...load("gmap"), ...remote.gmap });
    keep("tasks", tasks);
    snapshot();
    render();
  }

  // ---- データベース（Firebase） ----
  if (window.firebase) firebase.initializeApp({
    apiKey: "AIzaSyB2ajUONdRYrUndVr4anV9ezD32cUHZW3s",
    authDomain: "task-app-518509.firebaseapp.com",
    projectId: "task-app-518509",
    appId: "1:1040362414848:web:9198578e2a5e837da389e5"
  });
  const db = window.firebase && firebase.firestore();
  let doc = null, stop = null, queue = Promise.resolve();

  // データベースとまとめてから保存する（順番に1つずつ実行）
  function cloud() {
    const ref = doc;
    if (!ref) return queue;
    queue = queue.then(() => db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (ref !== doc) return;
      merge(snap.exists ? JSON.parse(snap.data().json) : {});
      tx.set(ref, { json: JSON.stringify({ tasks, deleted: load("deleted"), gmap: load("gmap") }) });
    })).then(() => status("保存しました"))
      .catch(e => status("保存できませんでした（" + e.code + "）"));
    return queue;
  }

  if (window.firebase) firebase.auth().onAuthStateChanged(user => {
    if (stop) stop();
    stop = doc = null;
    $("login").textContent = user ? "ログアウト" : "ログイン";
    if (!user) return status("未ログイン（この端末だけに保存）");
    // 別の人がログインしたときは、前の人のデータを混ぜない
    const owner = localStorage.getItem("owner");
    if (owner && owner !== user.uid) {
      tasks = [];
      ["tasks", "deleted", "snap", "gmap"].forEach(k => localStorage.removeItem(k));
      render();
    }
    localStorage.setItem("owner", user.uid);
    doc = db.collection("users").doc(user.uid);
    cloud();
    // ほかの端末の変更をすぐ受け取る
    stop = doc.onSnapshot(snap => {
      if (snap.exists && !snap.metadata.hasPendingWrites) { merge(JSON.parse(snap.data().json)); syncSoon(); }
    }, e => status("読み込めませんでした（" + e.code + "）"));
  });

  $("login").onclick = () => {
    if (!window.firebase) return status("ログイン機能を読み込めません。公開URLを開き直してください");
    if (doc) return firebase.auth().signOut();
    firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider())
      .catch(e => status("ログインできませんでした（" + e.code + "）"));
  };
  window.addEventListener?.("online", cloud);

  // 画面に戻ったときに、最新の内容を取り込む
  document.addEventListener("visibilitychange", () => { if (!document.hidden && token) syncSoon(); });
  stamp();
  keep("tasks", tasks);

  // ---- Googleカレンダー連携 ----
  const API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
  let token = "", syncing = false, again = false;
  const status = text => { $("status").textContent = text; };

  $("google").onclick = () => {
    if (!window.google) return status("Googleを読み込めません。少し待ってください");
    google.accounts.oauth2.initTokenClient({
      client_id: "385027013865-jb85e5dm4dikeum3rco28te7149e6dmc.apps.googleusercontent.com",
      scope: SCOPES.join(" "),
      callback: r => {
        if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES))
          return status("カレンダーを許可してください");
        token = r.access_token;
        syncSoon();
      }
    }).requestAccessToken();
  };

  async function call(method, path, body) {
    const res = await fetch(API + path, {
      method,
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: body && JSON.stringify(body)
    });
    // 404と410は、カレンダー側ですでに消えている
    if (res.status === 404 || res.status === 410) return null;
    if (res.status === 409) return { conflict: true };
    if (res.status === 401) token = "";
    if (!res.ok) throw new Error(res.status);
    return res.status === 204 ? {} : res.json();
  }

  // タスクと前回送った内容を比べて、違う分だけ反映する
  async function syncSoon() {
    if (!token) return;
    if (syncing) { again = true; return; }
    syncing = true;
    status("カレンダーに反映中…");
    try {
      stamp();
      const before = localStorage.getItem("gmap");
      const map = JSON.parse(localStorage.getItem("gmap")) || {};
      const store = () => localStorage.setItem("gmap", JSON.stringify(map));
      const wanted = {};
      for (const t of tasks.filter(t => t.due)) {
        t.id = t.id || Date.now().toString(36) + Math.random().toString(36).slice(2);
        const end = new Date(t.due + "T00:00");
        end.setDate(end.getDate() + 1);
        wanted[t.id] = {
          summary: (t.done ? "✓ " : "") + t.text,
          start: { date: t.due },
          end: { date: end.toLocaleDateString("sv-SE") }
        };
      }
      localStorage.setItem("tasks", JSON.stringify(tasks));
      for (const id of Object.keys(map)) {
        if (wanted[id]) continue;
        await call("DELETE", "/" + map[id].event);
        delete map[id]; store();
      }
      for (const [id, body] of Object.entries(wanted)) {
        const sig = JSON.stringify(body);
        if (map[id] && map[id].sig === sig) continue;
        const live = { ...body, status: "confirmed" };
        let ev = map[id] && await call("PATCH", "/" + map[id].event, live);
        if (!ev) {
          const eid = "t" + [...id].map(c => c.charCodeAt(0).toString(16)).join("");
          ev = await call("POST", "", { ...body, id: eid });
          if (ev && ev.conflict) ev = await call("PATCH", "/" + eid, live);
        }
        if (!ev) throw new Error("404");
        map[id] = { event: ev.id, sig }; store();
      }
      if (localStorage.getItem("gmap") !== before) await cloud();
      status("カレンダーに反映しました");
    } catch (e) {
      again = false;
      status("反映できませんでした（" + e.message + "）。もう一度連携してください");
    }
    syncing = false;
    if (again) { again = false; syncSoon(); }
  }

  render();
