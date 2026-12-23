const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });

const enc = new TextEncoder();
const toHex = (buf) => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => new Uint8Array(hex.match(/.{1,2}/g).map(x => parseInt(x, 16)));

async function derive(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: fromHex(saltHex), iterations: 210000, hash: "SHA-256" },
    key, 256
  );
  return toHex(bits);
}
async function sha256(value) {
  return toHex(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}
function cookieValue(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  const part = cookie.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : null;
}
async function currentUser(request, env) {
  const token = cookieValue(request, "llr_session");
  if (!token) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(
    "SELECT users.id, users.email, users.role, users.membership_tier, users.membership_expires_at " +
    "FROM sessions JOIN users ON users.id=sessions.user_id " +
    "WHERE sessions.token_hash=? AND sessions.expires_at > datetime('now')"
  ).bind(tokenHash).first();
  return row || null;
}
function admin(request, env) {
  return !!env.ADMIN_KEY && request.headers.get("X-Admin-Key") === env.ADMIN_KEY;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/api/health") return json({ ok: true, app: env.APP_NAME || "六合资料雷达" });

    if (path === "/api/register" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12)
        return json({ error: "请填写有效邮箱，密码至少12位。" }, 400);
      const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
      const hash = await derive(password, salt);
      try {
        await env.DB.prepare("INSERT INTO users(email,password_hash,password_salt) VALUES(?,?,?)")
          .bind(email, hash, salt).run();
      } catch {
        return json({ error: "该邮箱可能已注册。" }, 409);
      }
      return json({ ok: true, message: "注册成功。正式开放前仍需添加邮箱验证。" }, 201);
    }

    if (path === "/api/login" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const user = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
      if (!user || await derive(password, user.password_salt) !== user.password_hash)
        return json({ error: "邮箱或密码不正确。" }, 401);
      const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
      const tokenHash = await sha256(token);
      await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,datetime('now','+7 days'))")
        .bind(tokenHash, user.id).run();
      return new Response(JSON.stringify({ ok: true, email: user.email }), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "set-cookie": `llr_session=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`
        }
      });
    }

    if (path === "/api/logout" && request.method === "POST") {
      const token = cookieValue(request, "llr_session");
      if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256(token)).run();
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json", "set-cookie": "llr_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" }
      });
    }

    if (path === "/api/me") {
      const user = await currentUser(request, env);
      return user ? json({ user }) : json({ user: null }, 401);
    }

    if (path === "/api/records") {
      const issue = url.searchParams.get("issue");
      let stmt = issue
        ? env.DB.prepare("SELECT r.id,r.issue_label,r.title,r.published_at,r.collected_at,r.source_url,r.verification_status,s.name AS source_name FROM records r LEFT JOIN sources s ON s.id=r.source_id WHERE r.issue_label=? ORDER BY r.collected_at DESC LIMIT 100").bind(issue)
        : env.DB.prepare("SELECT r.id,r.issue_label,r.title,r.published_at,r.collected_at,r.source_url,r.verification_status,s.name AS source_name FROM records r LEFT JOIN sources s ON s.id=r.source_id ORDER BY r.collected_at DESC LIMIT 100");
      const { results } = await stmt.all();
      return json({ results });
    }

    if (path === "/api/admin/source" && request.method === "POST") {
      if (!admin(request, env)) return json({ error: "未授权" }, 401);
      const b = await request.json();
      if (!b.name || !b.url) return json({ error: "来源名称和网址必填" }, 400);
      await env.DB.prepare("INSERT INTO sources(name,url,status,notes) VALUES(?,?,?,?)")
        .bind(String(b.name), String(b.url), String(b.status || "pending"), String(b.notes || "")).run();
      return json({ ok: true });
    }

    if (path === "/api/admin/record" && request.method === "POST") {
      if (!admin(request, env)) return json({ error: "未授权" }, 401);
      const b = await request.json();
      if (!b.issue_label || !b.title || !b.source_url || !b.content_text)
        return json({ error: "期数、标题、来源网址和正文必填" }, 400);
      await env.DB.prepare(
        "INSERT INTO records(source_id,issue_label,title,published_at,source_url,content_text,verification_status) VALUES(?,?,?,?,?,?,?)"
      ).bind(b.source_id || null, String(b.issue_label), String(b.title), b.published_at || null,
        String(b.source_url), String(b.content_text), String(b.verification_status || "unverified")).run();
      return json({ ok: true });
    }

    if (path === "/api/admin/membership" && request.method === "POST") {
      if (!admin(request, env)) return json({ error: "未授权" }, 401);
      const b = await request.json();
      if (!b.email || !["free", "standard", "premium"].includes(b.tier))
        return json({ error: "邮箱或会员等级无效" }, 400);
      await env.DB.prepare("UPDATE users SET membership_tier=?, membership_expires_at=? WHERE email=?")
        .bind(b.tier, b.expires_at || null, String(b.email).toLowerCase()).run();
      return json({ ok: true, note: "仅为管理员手动设置会员状态；尚未接入支付。" });
    }

    return env.ASSETS.fetch(request);
  }
};
