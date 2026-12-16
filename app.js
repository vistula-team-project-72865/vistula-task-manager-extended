// Task Manager Extended – Supabase REST API (no backend server)
// Tables: categories (id, name) 1 ──< many tasks (id, title, description, completed, category_id)

let API_URL = '';   // e.g. https://xxxx.supabase.co/rest/v1
let HEADERS = {};
let editingId = null;
let categories = []; // cached list of {id, name}

const $ = (id) => document.getElementById(id);
const form = $('task-form');
const titleInput = $('task-title');
const descInput = $('task-description');
const taskCategory = $('task-category');
const taskColor = $('task-color');
const submitBtn = $('task-submit');
const cancelBtn = $('task-cancel');
const formHeading = $('form-heading');
const list = $('task-list');
const statusEl = $('status-message');
const categoryList = $('category-list');
const categoryForm = $('category-form');
const categoryName = $('category-name');
const filterCategory = $('filter-category');
const filterStatus = $('filter-status');

function showStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.className = isError ? 'error' : 'ok';
}

// One helper for every REST call: adds the API key headers and turns HTTP errors into exceptions.
async function api(path, options = {}) {
  const res = await fetch(API_URL + path, { ...options, headers: { ...HEADERS, ...(options.headers || {}) } });
  if (!res.ok) {
    let detail = res.statusText;
    try { const body = await res.json(); detail = body.message || JSON.stringify(body); } catch (_) {}
    throw new Error(`HTTP ${res.status}: ${detail}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

/* ---------- Categories ---------- */

// GET /categories?select=*
async function loadCategories() {
  categories = await api('/categories?select=*&order=name.asc');
  renderCategories();
}

function renderCategories() {
  categoryList.innerHTML = '';
  for (const c of categories) {
    const li = document.createElement('li');
    li.textContent = c.name;
    categoryList.appendChild(li);
  }

  // Fill both dropdowns, keeping the currently selected values
  const keepTask = taskCategory.value;
  const keepFilter = filterCategory.value;
  taskCategory.innerHTML = '<option value="">– choose category –</option>';
  filterCategory.innerHTML = '<option value="">All categories</option>';
  for (const c of categories) {
    taskCategory.add(new Option(c.name, c.id));
    filterCategory.add(new Option(c.name, c.id));
  }
  taskCategory.value = keepTask;
  filterCategory.value = keepFilter;
}

// POST /categories
categoryForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = categoryName.value.trim();
  if (!name) { showStatus('Category name is required.', true); return; }
  try {
    await api('/categories', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ name })
    });
    categoryForm.reset();
    await loadCategories();
    showStatus(`Category "${name}" added.`);
  } catch (err) {
    // 409 Conflict comes from the UNIQUE constraint on categories.name
    showStatus('Could not add category. ' + (err.message.includes('409') ? 'It already exists.' : err.message), true);
  }
});

/* ---------- Tasks ---------- */

// Builds the query from the filters, e.g.
// /tasks?select=*,categories(name)&category_id=eq.1&completed=eq.false&order=id.asc
function buildTaskQuery() {
  const params = ['select=*,categories(name)'];  // embed category name through the foreign key
  if (filterCategory.value) params.push(`category_id=eq.${filterCategory.value}`);
  if (filterStatus.value) params.push(`completed=eq.${filterStatus.value}`);
  params.push('order=id.asc');
  return '/tasks?' + params.join('&');
}

async function loadTasks(message) {
  try {
    const tasks = await api(buildTaskQuery());
    renderTasks(tasks);
    showStatus(message || `Showing ${tasks.length} task(s).`);
  } catch (err) {
    showStatus('Could not load tasks. ' + err.message, true);
  }
}

function renderTasks(tasks) {
  list.innerHTML = '';
  if (!tasks.length) {
    list.innerHTML = '<p class="empty">No tasks match the current filters.</p>';
    return;
  }
  for (const task of tasks) {
    const item = document.createElement('div');
    item.className = 'task-item' + (task.completed ? ' done' : '');
    item.dataset.id = task.id;
    item.style.borderLeft = `6px solid ${task.color || '#3b82f6'}`;

    const title = document.createElement('h3');
    title.className = 'task-title';
    title.textContent = task.title;

    const desc = document.createElement('p');
    desc.className = 'task-description';
    desc.textContent = task.description || '';

    const meta = document.createElement('div');
    meta.className = 'task-meta';
    const category = document.createElement('span');
    category.className = 'task-category';
    // task.categories is the embedded object {name: "..."} (or null if no category)
    category.textContent = task.categories ? task.categories.name : 'No category';
    const status = document.createElement('span');
    status.className = 'task-status';
    status.textContent = task.completed ? 'Completed' : 'Incomplete';
    meta.append(category, status);

    const actions = document.createElement('div');
    actions.className = 'task-actions';
    actions.innerHTML = `
      <button type="button" class="toggle-task">${task.completed ? 'Mark incomplete' : 'Mark complete'}</button>
      <button type="button" class="edit-task">Edit</button>
      <button type="button" class="delete-task">Delete</button>`;

    item.append(title, desc, meta, actions);
    list.appendChild(item);
  }
}

function resetForm() {
  editingId = null;
  form.reset();
  formHeading.textContent = 'New task';
  submitBtn.textContent = 'Add Task';
  cancelBtn.hidden = true;
}

// POST /tasks   or   PATCH /tasks?id=eq.ID  (the PATCH also changes the category)
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  if (!title) { showStatus('Title is required.', true); return; }
  if (!taskCategory.value) { showStatus('Please choose a category.', true); return; }
  const payload = {
    title,
    description: descInput.value.trim() || null,
    category_id: Number(taskCategory.value),
    color: taskColor.value
  };
  submitBtn.disabled = true;
  try {
    let msg;
    if (editingId) {
      await api(`/tasks?id=eq.${editingId}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload)
      });
      msg = 'Task updated.';
    } else {
      await api('/tasks', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ ...payload, completed: false })
      });
      msg = 'Task added.';
    }
    resetForm();
    await loadTasks(msg);
  } catch (err) {
    showStatus('Could not save task. ' + err.message, true);
  } finally {
    submitBtn.disabled = false;
  }
});

cancelBtn.addEventListener('click', () => { resetForm(); showStatus('Edit cancelled.'); });

// Edit / toggle / delete buttons (one listener for the whole list = event delegation)
list.addEventListener('click', async (e) => {
  const item = e.target.closest('.task-item');
  if (!item) return;
  const id = item.dataset.id;
  try {
    if (e.target.classList.contains('edit-task')) {
      const rows = await api(`/tasks?id=eq.${id}&select=*`);
      if (!rows.length) throw new Error('Task not found.');
      const task = rows[0];
      editingId = task.id;
      titleInput.value = task.title;
      taskColor.value = task.color || '#3b82f6'
      descInput.value = task.description || '';
      taskCategory.value = task.category_id ?? '';
      formHeading.textContent = `Edit task #${task.id}`;
      submitBtn.textContent = 'Save Changes';
      cancelBtn.hidden = false;
      titleInput.focus();
      showStatus(`Editing task #${task.id}.`);
    } else if (e.target.classList.contains('toggle-task')) {
      const completed = !item.classList.contains('done');
      await api(`/tasks?id=eq.${id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ completed })
      });
      await loadTasks(completed ? 'Task marked complete.' : 'Task marked incomplete.');
    } else if (e.target.classList.contains('delete-task')) {
      if (!confirm('Delete this task?')) return;
      await api(`/tasks?id=eq.${id}`, { method: 'DELETE' });
      if (String(editingId) === String(id)) resetForm();
      await loadTasks('Task deleted.');
    }
  } catch (err) {
    showStatus('Operation failed. ' + err.message, true);
  }
});

// Changing a filter reloads the tasks with the new query
filterCategory.addEventListener('change', () => loadTasks());
filterStatus.addEventListener('change', () => loadTasks());

/* ---------- Start ---------- */

async function init() {
  try {
    const res = await fetch('config.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('config.json not found');
    const config = await res.json();
    if (!config.supabaseUrl || config.supabaseUrl.includes('YOUR_') ||
        !config.supabasePublishableKey || config.supabasePublishableKey.includes('YOUR_')) {
      throw new Error('Fill in supabaseUrl and supabasePublishableKey in config.json');
    }
    API_URL = config.supabaseUrl.replace(/\/$/, '') + '/rest/v1';
    HEADERS = { apikey: config.supabasePublishableKey, 'Content-Type': 'application/json' };
    await loadCategories();
    await loadTasks();
  } catch (err) {
    showStatus('Configuration error: ' + err.message, true);
  }
}

init();
