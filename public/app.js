const $ = (id) => document.getElementById(id);
const authView = $("authView");
const dashboard = $("dashboard");

function notice(message, type = "") {
  const box = $("notice");
  box.textContent = message;
  box.className = `notice ${type}`;
}
function switchTab(mode) {
  const login = mode === "login";
  $("loginTab").classList.toggle("active", login);
  $("registerTab").classList.toggle("active", !login);
  $("loginForm").classList.toggle("hidden", !login);
  $("registerForm").classList.toggle("hidden", login);
  notice("");
}
$("loginTab").addEventListener("click", () => switchTab("login"));
$("registerTab").addEventListener("click", () => switchTab("register"));

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed.");
  return data;
}
function showDashboard(user) {
  authView.classList.add("hidden");
  dashboard.classList.remove("hidden");
  $("welcome").textContent = `Welcome, ${user.name}!`;
  $("userEmail").textContent = user.email;
  $("avatar").textContent = user.name.trim().charAt(0).toUpperCase();
}
function showAuth() {
  dashboard.classList.add("hidden");
  authView.classList.remove("hidden");
  $("protectedOutput").classList.add("hidden");
}
$("registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("registerForm").querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const data = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: $("registerName").value,
        email: $("registerEmail").value,
        password: $("registerPassword").value
      })
    });
    showDashboard(data.user);
  } catch (error) { notice(error.message, "error"); }
  finally { button.disabled = false; }
});
$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("loginForm").querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: $("loginEmail").value,
        password: $("loginPassword").value
      })
    });
    showDashboard(data.user);
  } catch (error) { notice(error.message, "error"); }
  finally { button.disabled = false; }
});
$("protectedBtn").addEventListener("click", async () => {
  const output = $("protectedOutput");
  try {
    const data = await api("/api/protected");
    output.textContent = JSON.stringify(data, null, 2);
    output.classList.remove("hidden");
  } catch (error) {
    output.textContent = error.message;
    output.classList.remove("hidden");
  }
});
$("logoutBtn").addEventListener("click", async () => {
  try { await api("/api/auth/logout", { method: "POST", body: "{}" }); }
  catch (error) { console.error("Logout request failed:", error); }
  showAuth();
});
(async function restoreSession() {
  try {
    const data = await api("/api/auth/me");
    showDashboard(data.user);
  } catch (_) { showAuth(); }
})();
