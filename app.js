const BASE_URL = "https://openlibrary.org/search.json";
let isSearching = false; // evita peticiones duplicadas

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, maxRetries = 2) {
  let lastError = null;

  for (let intento = 0; intento <= maxRetries; intento++) {
    try {
      const response = await fetch(url);

      // 503 = servicio temporalmente no disponible, vale la pena reintentar
      if (response.status === 503 && intento < maxRetries) {
        console.warn(`503 recibido, reintentando... (intento ${intento + 1}/${maxRetries})`);
        await delay(1000 * (intento + 1)); // espera creciente: 1s, 2s...
        continue;
      }

      return response; // devuelve la respuesta (ok o con otro tipo de error)

    } catch (err) {
      lastError = err;
      if (intento < maxRetries) {
        await delay(1000 * (intento + 1));
        continue;
      }
    }
  }

  throw lastError; // si todos los reintentos fallaron por error de red
}

async function searchBooks(query) {
  const resultsContainer = document.getElementById("bookResults");
  const heading = document.getElementById("sectionHeading");
  heading.style.display = "none"; // oculta "Destacados" en cuanto el usuario busca

  if (!query || query.trim() === "") {
    loadFeaturedBooks();
    return;
  }

  if (isSearching) return; // evita spam de clics
  isSearching = true;

  resultsContainer.innerHTML = '<p class="status-message">Buscando en el catálogo...</p>';

  try {
    const url = `${BASE_URL}?q=${encodeURIComponent(query)}&limit=8`;
    const response = await fetchWithRetry(url, 2);

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      const mensaje = errorData?.error || errorData?.message || `Error ${response.status}`;

      if (response.status === 429) {
        resultsContainer.innerHTML = '<p class="status-message error">⚠️ Se ha superado el límite de peticiones. Espera unos minutos e inténtalo de nuevo.</p>';
      } else {
        resultsContainer.innerHTML = `<p class="status-message error">Error al consultar Open Library: ${escapeHtml(mensaje)}</p>`;
      }
      console.error("Open Library API error:", response.status, mensaje);
      return;
    }

    const data = await response.json();

    if (!data.docs || data.docs.length === 0) {
      resultsContainer.innerHTML = '<p class="status-message">No se encontraron resultados en el catálogo.</p>';
      return;
    }

    renderBooks(data.docs, resultsContainer);

  } catch (err) {
    // Error de red, CORS, etc. (tras agotar los reintentos)
    resultsContainer.innerHTML = `<p class="status-message error">Error de conexión: ${err.message}</p>`;
    console.error("Fetch error:", err);
  } finally {
    isSearching = false;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function renderBooks(items, container) {
  container.innerHTML = items.map((book, index) => {
    const titulo = escapeHtml(book.title || "Sin título");
    const autores = escapeHtml(book.author_name?.join(", ") || "Autor desconocido");
    const imagen = book.cover_i
      ? `https://covers.openlibrary.org/b/id/${encodeURIComponent(book.cover_i)}-M.jpg`
      : "";
    const anio = escapeHtml(book.first_publish_year || "S/F");
    const idioma = escapeHtml(book.language?.[0]?.toUpperCase() || "??");
    const numeroFicha = String(index + 1).padStart(6, "0");

    const thumbHtml = imagen
      ? `<img class="card-thumb" src="${imagen}" alt="Portada de ${titulo}">`
      : `<div class="card-thumb placeholder">Sin<br>portada</div>`;

    return `
      <article class="catalog-card">
        <span class="catalog-number">Ficha N.º ${numeroFicha}</span>
        <div class="card-stamp">${idioma}<br>${anio}</div>
        ${thumbHtml}
        <h3 class="card-title">${titulo}</h3>
        <p class="card-author">${autores}</p>
      </article>
    `;
  }).join("");
}

// ---- Libros destacados al cargar la página ----
const CATEGORIAS_DESTACADAS = [
  { etiqueta: "Clásicos de la literatura", consulta: "subject:classic literature" },
  { etiqueta: "Historia universal", consulta: "subject:history" },
  { etiqueta: "Ciencia y divulgación", consulta: "subject:science" },
  { etiqueta: "Poesía", consulta: "subject:poetry" },
  { etiqueta: "Ciencia ficción", consulta: "subject:science fiction" },
  { etiqueta: "Filosofía", consulta: "subject:philosophy" },
  { etiqueta: "Novela latinoamericana", consulta: "subject:Latin American fiction" },
];

async function loadFeaturedBooks() {
  const resultsContainer = document.getElementById("bookResults");
  const heading = document.getElementById("sectionHeading");

  // Rota la categoría según el día del año, así cambia cada día sin ser aleatorio
  const diaDelAnio = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000
  );
  const categoria = CATEGORIAS_DESTACADAS[diaDelAnio % CATEGORIAS_DESTACADAS.length];

  heading.innerHTML = `
    <h2>Destacados: ${categoria.etiqueta}</h2>
    <p>Selección del catálogo · escribe arriba para tu propia búsqueda</p>
  `;
  heading.style.display = "block";

  resultsContainer.innerHTML = '<p class="status-message">Cargando destacados...</p>';

  try {
    const url = `${BASE_URL}?q=${encodeURIComponent(categoria.consulta)}&limit=8`;
    const response = await fetchWithRetry(url, 2);

    if (!response.ok) {
      // Si falla la carga de destacados, no molestamos con errores técnicos:
      // simplemente mostramos la invitación a buscar.
      heading.style.display = "none";
      resultsContainer.innerHTML = '<p class="status-message">El catálogo te espera. Escribe un título, autor o tema arriba para comenzar.</p>';
      console.warn("No se pudieron cargar destacados:", response.status);
      return;
    }

    const data = await response.json();

    if (!data.docs || data.docs.length === 0) {
      heading.style.display = "none";
      resultsContainer.innerHTML = '<p class="status-message">El catálogo te espera. Escribe un título, autor o tema arriba para comenzar.</p>';
      return;
    }

    renderBooks(data.docs, resultsContainer);

  } catch (err) {
    heading.style.display = "none";
    resultsContainer.innerHTML = '<p class="status-message">El catálogo te espera. Escribe un título, autor o tema arriba para comenzar.</p>';
    console.warn("Error cargando destacados:", err);
  }
}

// ---- Conexión del botón y el input ----
const searchButton = document.getElementById("searchButton");
const searchInput = document.getElementById("searchInput"); // ← ajusta este id si no coincide

searchButton.addEventListener("click", () => {
  const query = searchInput.value;
  searchBooks(query);
});

// Permitir buscar también con la tecla Enter
searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    const query = searchInput.value;
    searchBooks(query);
  }
});

// Al cargar la página por primera vez, muestra libros destacados
document.addEventListener("DOMContentLoaded", loadFeaturedBooks);