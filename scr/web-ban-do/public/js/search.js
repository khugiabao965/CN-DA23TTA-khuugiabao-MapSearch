// ====== Tìm kiếm địa điểm bằng Nominatim ======
const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const clearBtn = document.getElementById('clear-btn');
const resultsList = document.getElementById('results-list');
const quickFilters = document.getElementById('quick-filters');

// Lớp chứa các marker kết quả
const markersLayer = L.layerGroup().addTo(map);

// Tăng mỗi lần tìm: chỉ kết quả của lần tìm mới nhất được hiển thị
let searchRequestId = 0;

function showMessage(text, cssClass = '') {
  resultsList.innerHTML = `<li class="list-group-item gm-empty ${cssClass}">${escapeHtml(text)}</li>`;
}

// Khung xương giữ chỗ trong lúc chờ kết quả
function showLoading() {
  resultsList.innerHTML =
    '<li class="list-group-item gm-skeleton" aria-hidden="true"><i></i><span></span><span></span></li>'.repeat(3) +
    '<li class="visually-hidden" role="status">Đang tìm kiếm...</li>';
}

// Biểu tượng nét mảnh theo loại địa điểm
const PLACE_ICONS = {
  school: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
  health: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
  food: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2 1-3 4-3 8h3"/>',
  bank: '<path d="M3 10 12 4l9 6zM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  place: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>'
};
function iconFor(place) {
  const t = place.type;
  let kind = 'place';
  if (['school', 'university', 'college', 'kindergarten'].includes(t)) kind = 'school';
  else if (['hospital', 'clinic', 'doctors', 'pharmacy', 'dentist'].includes(t)) kind = 'health';
  else if (['restaurant', 'cafe', 'fast_food', 'food_court', 'bar'].includes(t)) kind = 'food';
  else if (['bank', 'atm'].includes(t)) kind = 'bank';
  return `<svg class="gm-ico" viewBox="0 0 24 24" aria-hidden="true">${PLACE_ICONS[kind]}</svg>`;
}

// Nút ✕ chỉ hiện khi ô tìm kiếm có chữ
function updateClearBtn() {
  clearBtn.classList.toggle('d-none', !searchInput.value);
}
searchInput.addEventListener('input', updateClearBtn);

clearBtn.addEventListener('click', () => {
  searchRequestId++;
  searchInput.value = '';
  updateClearBtn();
  markersLayer.clearLayers();
  showMessage('Nhập từ khóa hoặc chọn một loại địa điểm để bắt đầu.');
  searchInput.focus();
});

function searchPlaces(query, onlyInView, isStale) {
  const b = map.getBounds();
  const params = {
    q: query,
    addressdetails: '1',
    limit: '10',
    countrycodes: 'vn',
    viewbox: [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].join(',')
  };
  if (onlyInView) params.bounded = '1';
  return nominatimFetch('search', params, isStale);
}

// Hiển thị kết quả lên bản đồ + danh sách
function renderResults(places) {
  markersLayer.clearLayers();
  resultsList.innerHTML = '';
  showTab('results');
  openPanel();

  if (places.length === 0) {
    showMessage('Không tìm thấy địa điểm phù hợp.');
    return;
  }

  const bounds = [];

  places.forEach((place) => {
    const lat = parseFloat(place.lat);
    const lon = parseFloat(place.lon);
    const name = place.name || place.display_name.split(',')[0];

    // Ghim đỏ + popup
    const marker = L.marker([lat, lon], { icon: redPin }).addTo(markersLayer);
    marker.bindPopup(
      () =>
        `<b>${escapeHtml(name)}</b><br>${escapeHtml(place.display_name)}` +
        '<div class="gm-actions">' + favButtonHtml(name, place.display_name, lat, lon) +
        routeButtonHtml(lat, lon) + '</div>'
    );
    bounds.push([lat, lon]);

    // Thẻ kết quả
    const li = document.createElement('li');
    li.className =
      'list-group-item list-group-item-action result-item d-flex gap-3 align-items-start';
    li.innerHTML =
      `<div class="result-icon">${iconFor(place)}</div>` +
      '<div class="result-text">' +
      `<div class="gm-title">${escapeHtml(name)}</div>` +
      `<div class="gm-sub">${escapeHtml(place.display_name)}</div></div>`;

    li.addEventListener('click', () => {
      map.flyTo([lat, lon], 17);
      marker.openPopup();
    });

    resultsList.appendChild(li);
  });

  if (bounds.length === 1) {
    map.setView(bounds[0], 17);
  } else {
    map.fitBounds(bounds, { padding: [60, 60] });
  }
}

async function handleSearch(query, onlyInView = false) {
  query = query.trim();
  if (!query) {
    openPanel();
    showMessage('Vui lòng nhập từ khóa tìm kiếm.');
    return;
  }

  const requestId = ++searchRequestId;
  const isStale = () => requestId !== searchRequestId;

  showTab('results');
  openPanel();
  showLoading();
  try {
    const places = await searchPlaces(query, onlyInView, isStale);
    if (places && !isStale()) renderResults(places);
  } catch (error) {
    console.error(error);
    if (!isStale()) showMessage('Có lỗi khi tìm kiếm. Vui lòng thử lại.', 'text-danger');
  }
}

searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  handleSearch(searchInput.value);
});

quickFilters.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-type]');
  if (!btn) return;
  const type = btn.dataset.type;
  searchInput.value = type;
  updateClearBtn();
  handleSearch(type, true);
});
