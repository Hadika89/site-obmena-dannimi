const state = {
  token: localStorage.getItem("student_exchange_token"),
  user: null,
  authMode: "login",
  page: 1,
  selectedMaterial: null
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";

  const response = await fetch(url, { ...options, headers });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) throw new Error(data?.error || "Не удалось выполнить запрос");
  return data;
}

function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  window.setTimeout(() => element.classList.remove("show"), 2500);
}

function setView(view) {
  $$(".view").forEach((element) => element.classList.toggle("active", element.id === `view-${view}`));
  $$(".nav-link").forEach((element) => element.classList.toggle("active", element.dataset.view === view));
  $(".main-nav").classList.remove("open");
  window.scrollTo({ top: 0, behavior: "smooth" });

  if (view === "library") loadLibrary();
  if (view === "upload" && !state.user) openAuth("login");
  if (view === "moderation") loadModeration();
  if (view === "profile") loadProfile();
}

$$("[data-view]").forEach((element) => {
  element.addEventListener("click", (event) => {
    event.preventDefault();
    setView(element.dataset.view);
  });
});

$("#menuToggle").addEventListener("click", () => $(".main-nav").classList.toggle("open"));

function openAuth(mode) {
  state.authMode = mode;
  $("#authTitle").textContent = mode === "login" ? "Вход в аккаунт" : "Регистрация";
  $("#nameField").classList.toggle("hidden", mode === "login");
  $("#nameField input").required = mode === "register";
  $("#authSubmit").textContent = mode === "login" ? "Войти" : "Создать аккаунт";
  $("#switchAuth").textContent = mode === "login" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти";
  $("#authMessage").textContent = "";
  $("#authMessage").classList.remove("error");
  $("#authModal").classList.remove("hidden");
}

function closeAuth() {
  $("#authModal").classList.add("hidden");
}

$("#loginOpen").addEventListener("click", () => openAuth("login"));
$("#registerOpen").addEventListener("click", () => openAuth("register"));
$("#switchAuth").addEventListener("click", () => openAuth(state.authMode === "login" ? "register" : "login"));
$$("[data-close-modal]").forEach((element) => element.addEventListener("click", closeAuth));
$$("[data-close-material]").forEach((element) => element.addEventListener("click", closeMaterial));

$("#authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
  try {
    const result = await api(`/api/auth/${state.authMode}`, {
      method: "POST",
      body: JSON.stringify(payload)
    });
    state.token = result.token;
    state.user = result.user;
    localStorage.setItem("student_exchange_token", state.token);
    closeAuth();
    updateHeader();
    toast(state.authMode === "login" ? "Вы вошли в аккаунт" : "Аккаунт создан");
    if ($("#view-upload").classList.contains("active")) setView("upload");
  } catch (error) {
    $("#authMessage").textContent = error.message;
    $("#authMessage").classList.add("error");
  }
});

function updateHeader() {
  const authenticated = Boolean(state.user);
  $("#loginOpen").classList.toggle("hidden", authenticated);
  $("#registerOpen").classList.toggle("hidden", authenticated);
  $("#profileButton").classList.toggle("hidden", !authenticated);
  $("#moderationNav").classList.toggle("hidden", !state.user || !["moderator", "admin"].includes(state.user.role));
  if (authenticated) $("#profileButton").textContent = state.user.name.slice(0, 1).toUpperCase();
  $("#profileButton").onclick = () => setView("profile");
}

async function refreshUser() {
  if (!state.token) {
    updateHeader();
    return;
  }
  try {
    state.user = await api("/api/auth/me");
  } catch {
    state.token = null;
    state.user = null;
    localStorage.removeItem("student_exchange_token");
  }
  updateHeader();
}

function materialCard(material) {
  const date = new Date(material.createdAt).toLocaleDateString("ru-RU");
  return `<button class="material-card" type="button" data-material="${escapeHTML(material.id)}">
    <span class="card-discipline">${escapeHTML(material.discipline)}</span>
    <strong>${escapeHTML(material.title)}</strong>
    <span class="card-topic">${escapeHTML(material.topic)}</span>
    <span class="card-footer">${escapeHTML(material.authorName)} · ${date}</span>
  </button>`;
}

function bindMaterialCards(container) {
  container.querySelectorAll("[data-material]").forEach((card) => {
    card.addEventListener("click", () => openMaterial(card.dataset.material));
  });
}

async function loadFeatured() {
  try {
    const data = await api("/api/search?limit=3");
    $("#featuredMaterials").innerHTML = data.items.length
      ? data.items.map(materialCard).join("")
      : '<div class="empty-state">Опубликованных материалов пока нет.</div>';
    bindMaterialCards($("#featuredMaterials"));
  } catch {
    $("#featuredMaterials").innerHTML = '<div class="empty-state">Не удалось загрузить материалы.</div>';
  }
}

async function loadDisciplines() {
  const select = $("#disciplineFilter");
  try {
    const names = await api("/api/search/disciplines");
    const current = select.value;
    select.innerHTML = '<option value="">Все дисциплины</option>' +
      names.map((name) => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join("");
    select.value = current;
  } catch {
    // Фильтр остаётся доступен, даже если список дисциплин временно не загрузился.
  }
}

async function loadLibrary() {
  await loadDisciplines();
  const params = new URLSearchParams({
    q: $("#searchInput").value.trim(),
    discipline: $("#disciplineFilter").value,
    page: String(state.page),
    limit: "12"
  });

  try {
    const data = await api(`/api/search?${params}`);
    $("#resultsCount").textContent = `Найдено материалов: ${data.total}`;
    $("#libraryMaterials").innerHTML = data.items.length
      ? data.items.map(materialCard).join("")
      : '<div class="empty-state">По вашему запросу ничего не найдено.</div>';
    bindMaterialCards($("#libraryMaterials"));
    $("#pagination").innerHTML = Array.from({ length: data.pages }, (_, index) =>
      `<button type="button" class="${index + 1 === data.page ? "active" : ""}" data-page="${index + 1}">${index + 1}</button>`
    ).join("");
    $$("#pagination button").forEach((button) => {
      button.addEventListener("click", () => {
        state.page = Number(button.dataset.page);
        loadLibrary();
      });
    });
  } catch (error) {
    $("#libraryMaterials").innerHTML = `<div class="empty-state">${escapeHTML(error.message)}</div>`;
  }
}

$("#searchButton").addEventListener("click", () => {
  state.page = 1;
  loadLibrary();
});
$("#searchInput").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    state.page = 1;
    loadLibrary();
  }
});
$("#disciplineFilter").addEventListener("change", () => {
  state.page = 1;
  loadLibrary();
});
$("#clearSearch").addEventListener("click", () => {
  $("#searchInput").value = "";
  $("#disciplineFilter").value = "";
  state.page = 1;
  loadLibrary();
});

async function openMaterial(id) {
  try {
    const materials = await api("/api/search?limit=100");
    const material = materials.items.find((item) => item.id === id);
    if (!material) throw new Error("Материал не найден. Обновите список.");
    state.selectedMaterial = material;
    $("#detailDiscipline").textContent = material.discipline;
    $("#materialTitle").textContent = material.title;
    $("#detailTopic").textContent = material.topic;
    $("#detailDescription").textContent = material.description || "Описание не добавлено.";
    $("#detailInfo").textContent = `Автор: ${material.authorName} · Скачиваний: ${material.downloadCount || 0} · Файл: ${material.originalName}`;
    $("#detailMessage").textContent = "";
    $("#materialModal").classList.remove("hidden");
  } catch (error) {
    toast(error.message);
  }
}

function closeMaterial() {
  $("#materialModal").classList.add("hidden");
  state.selectedMaterial = null;
}

$("#downloadMaterial").addEventListener("click", async () => {
  if (!state.selectedMaterial) return;
  if (!state.user) {
    closeMaterial();
    openAuth("login");
    return;
  }
  try {
    const response = await fetch(`/api/materials/${encodeURIComponent(state.selectedMaterial.id)}/download`, {
      headers: { Authorization: `Bearer ${state.token}` }
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || "Не удалось скачать файл");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = state.selectedMaterial.originalName;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast("Загрузка файла началась");
  } catch (error) {
    $("#detailMessage").textContent = error.message;
    $("#detailMessage").classList.add("error");
  }
});

$("#fileInput").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (file && file.size > 20 * 1024 * 1024) {
    event.target.value = "";
    $("#uploadMessage").textContent = "Размер файла превышает 20 МБ.";
    $("#uploadMessage").classList.add("error");
  } else {
    $("#uploadMessage").textContent = file ? `Выбран файл: ${file.name}` : "";
    $("#uploadMessage").classList.remove("error");
  }
});

$("#uploadForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!state.user) {
    openAuth("login");
    return;
  }
  const file = $("#fileInput").files[0];
  if (!file) {
    $("#uploadMessage").textContent = "Выберите файл.";
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    $("#uploadMessage").textContent = "Размер файла превышает 20 МБ.";
    return;
  }
  try {
    await api("/api/materials", { method: "POST", body: new FormData(event.currentTarget) });
    $("#uploadForm").reset();
    $("#uploadMessage").textContent = "Материал отправлен на модерацию.";
    $("#uploadMessage").classList.remove("error");
    toast("Материал отправлен на модерацию");
  } catch (error) {
    $("#uploadMessage").textContent = error.message;
    $("#uploadMessage").classList.add("error");
  }
});

async function loadModeration() {
  try {
    const items = await api("/api/moderation/queue");
    $("#moderationList").innerHTML = items.length ? items.map((item) => `
      <article class="moderation-item">
        <div>
          <h3>${escapeHTML(item.title)}</h3>
          <p>${escapeHTML(item.discipline)} · ${escapeHTML(item.topic)}</p>
          <p>${escapeHTML(item.description)}</p>
          <p>Автор: ${escapeHTML(item.authorName)} · Файл: ${escapeHTML(item.originalName)}</p>
        </div>
        <div class="moderation-actions">
          <button class="primary-button compact" data-approve="${escapeHTML(item.id)}">Опубликовать</button>
          <button class="secondary-button compact" data-reject="${escapeHTML(item.id)}">Отклонить</button>
        </div>
      </article>`).join("") : '<div class="empty-state">Новых материалов на проверку нет.</div>';

    $$("[data-approve]").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          await api(`/api/moderation/${button.dataset.approve}/publish`, { method: "PATCH" });
          toast("Материал опубликован");
          loadModeration();
        } catch (error) { toast(error.message); }
      });
    });
    $$("[data-reject]").forEach((button) => {
      button.addEventListener("click", async () => {
        const reason = window.prompt("Укажите причину отклонения (не менее 3 символов):");
        if (!reason) return;
        try {
          await api(`/api/moderation/${button.dataset.reject}/reject`, {
            method: "PATCH", body: JSON.stringify({ reason })
          });
          toast("Материал отклонён");
          loadModeration();
        } catch (error) { toast(error.message); }
      });
    });
  } catch (error) {
    $("#moderationList").innerHTML = `<div class="empty-state">${escapeHTML(error.message)}</div>`;
  }
}

async function loadProfile() {
  if (!state.user) {
    openAuth("login");
    return;
  }
  try {
    const materials = await api("/api/materials/mine");
    const statusNames = { pending: "На проверке", published: "Опубликован", rejected: "Отклонён" };
    $("#profilePanel").innerHTML = `
      <h2>${escapeHTML(state.user.name)}</h2>
      <p>${escapeHTML(state.user.email)}</p>
      <p>Роль: ${escapeHTML(state.user.role)}</p>
      <h3>Мои материалы (${materials.length})</h3>
      ${materials.length ? materials.map((item) => `
        <div class="profile-material">
          <div><strong>${escapeHTML(item.title)}</strong><span>${escapeHTML(item.discipline)}</span></div>
          <span class="status">${statusNames[item.status] || escapeHTML(item.status)}</span>
          ${item.rejectionReason ? `<p>Причина: ${escapeHTML(item.rejectionReason)}</p>` : ""}
        </div>`).join("") : "<p>Вы ещё не добавляли материалы.</p>"}
      <button class="secondary-button" id="logoutButton">Выйти из аккаунта</button>`;
    $("#logoutButton").addEventListener("click", () => {
      state.token = null;
      state.user = null;
      localStorage.removeItem("student_exchange_token");
      updateHeader();
      setView("home");
      toast("Вы вышли из аккаунта");
    });
  } catch (error) {
    $("#profilePanel").textContent = error.message;
  }
}

(async function init() {
  await refreshUser();
  await loadFeatured();
})();
