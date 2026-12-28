// ====== Lấy địa chỉ khi bấm bản đồ + định vị người dùng ======

// ---------- 1. Bấm vào bản đồ -> lấy địa chỉ ----------
let clickMarker = null;

// Như Google Maps: bấm khi đang mở popup chỉ đóng popup, bấm đúp chỉ phóng to
const DBLCLICK_MS = 300;
let popupOpen = false;
let closedPopupOnClick = false;
let clickTimer = null;
map.on('popupopen', () => { popupOpen = true; });
map.on('popupclose', () => { popupOpen = false; });
// preclick chạy trước khi Leaflet tự đóng popup
map.on('preclick', () => { closedPopupOnClick = popupOpen; });
map.on('dblclick', () => clearTimeout(clickTimer));

map.on('click', (e) => {
  clearTimeout(clickTimer);
  if (closedPopupOnClick) return;
  clickTimer = setTimeout(() => showAddress(e.latlng), DBLCLICK_MS);
});

async function showAddress({ lat, lng }) {

  // Chỉ giữ 1 marker "điểm vừa bấm"
  if (clickMarker) map.removeLayer(clickMarker);
  const marker = L.marker([lat, lng], { icon: redPin }).addTo(map);
  clickMarker = marker;
  marker.bindPopup('Đang lấy địa chỉ...').openPopup();

  // Bỏ qua kết quả của lần bấm cũ nếu người dùng đã bấm sang điểm khác
  const isStale = () => marker !== clickMarker;
  const coords = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  try {
    const data = await nominatimFetch('reverse', { lat, lon: lng }, isStale);
    if (!data || isStale()) return;
    const address = data.display_name || 'Không xác định được địa chỉ';
    marker.setPopupContent(
      `<b>Địa chỉ:</b><br>${escapeHtml(address)}<br>` +
      `<small class="text-muted">Tọa độ: ${coords}</small>` +
      routeButtonHtml(lat, lng)
    );
  } catch (error) {
    console.error(error);
    if (isStale()) return;
    marker.setPopupContent(
      `Không lấy được địa chỉ.<br><small>Tọa độ: ${coords}</small>`
    );
  }
}

// ---------- 2. Định vị vị trí người dùng ----------
const locateBtn = document.getElementById('locate-btn');
let userMarker = null;
let accuracyCircle = null;

function setLocating(isLocating) {
  locateBtn.disabled = isLocating;
  locateBtn.classList.toggle('loading', isLocating);
}

// Lấy vị trí hiện tại, vẽ chấm xanh và vòng sai số; trả về [vĩ độ, kinh độ]
function locateUser() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Trình duyệt của bạn không hỗ trợ định vị.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;

        // Xóa dấu cũ nếu có
        if (userMarker) map.removeLayer(userMarker);
        if (accuracyCircle) map.removeLayer(accuracyCircle);

        accuracyCircle = L.circle([latitude, longitude], {
          radius: accuracy,
          color: '#0d6efd',
          fillOpacity: 0.1
        }).addTo(map);

        userMarker = L.circleMarker([latitude, longitude], {
          radius: 8,
          color: '#fff',
          weight: 2,
          fillColor: '#0d6efd',
          fillOpacity: 1,
          bubblingMouseEvents: false
        }).addTo(map);
        userMarker.bindPopup(
          `<b>Bạn đang ở đây</b><br><small>Sai số khoảng ${Math.round(accuracy)} m</small>`
        );

        resolve([latitude, longitude]);
      },
      (error) => {
        let msg = 'Không xác định được vị trí.';
        if (error.code === error.PERMISSION_DENIED) {
          msg = 'Bạn đã chặn quyền truy cập vị trí. Hãy cho phép trong cài đặt trình duyệt.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          msg = 'Thiết bị không lấy được thông tin vị trí.';
        } else if (error.code === error.TIMEOUT) {
          msg = 'Quá thời gian chờ, vui lòng thử lại.';
        }
        reject(new Error(msg));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

locateBtn.addEventListener('click', async () => {
  setLocating(true);
  try {
    const position = await locateUser();
    userMarker.openPopup();
    map.flyTo(position, 16);
  } catch (error) {
    showToast(error.message, true);
  }
  setLocating(false);
});

// ---------- 3. Chỉ đường từ vị trí hiện tại đến một địa điểm (OSRM) ----------
const routeInfo = document.getElementById('route-info');
const routeText = document.getElementById('route-text');
let routeLayer = null;

// Tăng mỗi lần tìm hoặc xóa đường: chỉ kết quả của lần mới nhất được hiển thị
let routeRequestId = 0;

// Nút trong popup; sự kiện bấm được gắn ở favorites.js (popupopen)
function routeButtonHtml(lat, lon) {
  return (
    '<div class="mt-2">' +
    `<button type="button" class="gm-pill gm-pill-primary route-btn" data-lat="${lat}" data-lon="${lon}">` +
    '<svg class="gm-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11 22 2l-9 19-2-8-8-2z"/></svg> Chỉ đường</button></div>'
  );
}

function clearRoute() {
  routeRequestId++;
  if (routeLayer) map.removeLayer(routeLayer);
  routeLayer = null;
  routeInfo.classList.add('d-none');
}

function showRouteInfo(text) {
  routeText.textContent = text;
  routeInfo.classList.remove('d-none');
}

function formatDuration(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} phút`;
  return `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;
}

function formatDistance(meters) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`;
}

async function routeTo(lat, lon) {
  clearRoute();
  const requestId = routeRequestId;
  const isStale = () => requestId !== routeRequestId;
  const fail = (message) => {
    if (isStale()) return;
    clearRoute();
    showToast(message, true);
  };

  showRouteInfo('Đang tìm đường...');

  let from;
  try {
    from = await locateUser();
  } catch (error) {
    fail(error.message);
    return;
  }
  if (isStale()) return;

  try {
    // OSRM nhận tọa độ theo thứ tự kinh độ, vĩ độ
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${lon},${lat}` +
      '?overview=full&geometries=geojson',
      { signal: AbortSignal.timeout(15000) }
    );
    const data = await response.json();
    if (isStale()) return;
    if (data.code !== 'Ok' || !data.routes.length) {
      fail('Không tìm được đường đi tới địa điểm này.');
      return;
    }

    const route = data.routes[0];
    // interactive: false để bấm lên đường đi vẫn tra được địa chỉ như bấm bản đồ
    // Hai lớp chồng nhau: viền đậm bên dưới, nét sáng bên trên
    routeLayer = L.featureGroup([
      L.geoJSON(route.geometry, { interactive: false, style: { color: '#1558b0', weight: 8 } }),
      L.geoJSON(route.geometry, { interactive: false, style: { color: '#4285f4', weight: 5 } })
    ]).addTo(map);
    map.closePopup();
    // Trên màn hình rộng, bảng kết quả nằm bên trái: chừa chỗ để nó không che đường đi
    const panelRight = panel.getBoundingClientRect().right;
    map.fitBounds(routeLayer.getBounds(), {
      paddingTopLeft: [panelRight < window.innerWidth / 2 ? panelRight + 40 : 60, 80],
      paddingBottomRight: [60, 80]
    });
    showRouteInfo(`Ô tô · ${formatDistance(route.distance)} · khoảng ${formatDuration(route.duration)}`);
  } catch (error) {
    console.error(error);
    fail('Có lỗi khi tìm đường. Vui lòng thử lại.');
  }
}

document.getElementById('route-clear').addEventListener('click', clearRoute);
