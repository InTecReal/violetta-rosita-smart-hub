let weatherCache = {
  temp: null,
  description: '',
  city: '',
  updatedAt: 0
};

const WMO_CODES_IT = {
  0: 'cielo sereno',
  1: 'prevalentemente sereno',
  2: 'parzialmente nuvoloso',
  3: 'nuvoloso',
  45: 'nebbia',
  48: 'nebbia con brina',
  51: 'pioggerella leggera',
  53: 'pioggerella moderata',
  55: 'pioggerella intensa',
  61: 'pioggia debole',
  63: 'pioggia moderata',
  65: 'pioggia forte',
  71: 'neve debole',
  73: 'neve moderata',
  75: 'neve forte',
  80: 'rovesci leggeri',
  81: 'rovesci moderati',
  82: 'rovesci forti',
  95: 'temporale',
  96: 'temporale con grandine'
};

export function startClock() {
  const timeEl = document.getElementById('clock-time');
  const dateEl = document.getElementById('clock-date');
  const dateFmt = new Intl.DateTimeFormat('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  let lastMinute = -1;
  let lastDay = -1;

  const update = () => {
    const now = new Date();
    const m = now.getMinutes();
    if (m === lastMinute) return;
    lastMinute = m;

    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    if (timeEl) timeEl.textContent = `${hh}:${mm}`;

    const d = now.getDate();
    if (d !== lastDay && dateEl) {
      lastDay = d;
      dateEl.textContent = dateFmt.format(now);
    }
  };

  update();
  return setInterval(update, 4000);
}

export function getSpokenTime() {
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes();
  if (m === 0) return `Sono le ${h} in punto.`;
  return `Sono le ${h} e ${m < 10 ? 'zero ' + m : m}.`;
}

export async function fetchLocalWeather(cityName = '') {
  const badge = document.getElementById('weather-badge');
  try {
    let lat = null;
    let lon = null;
    let resolvedCity = cityName.trim();

    if (resolvedCity) {
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(resolvedCity)}&count=1&language=it&format=json`
      );
      const geoData = await geoRes.json();
      if (geoData.results && geoData.results.length > 0) {
        lat = geoData.results[0].latitude;
        lon = geoData.results[0].longitude;
        resolvedCity = geoData.results[0].name;
      }
    }

    if (lat === null || lon === null) {
      const pos = await getCurrentPositionSafe();
      lat = pos.lat;
      lon = pos.lon;
      if (!resolvedCity) resolvedCity = 'la tua zona';
    }

    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&timezone=auto`
    );
    const data = await res.json();
    if (data.current_weather) {
      const temp = Math.round(data.current_weather.temperature);
      const code = data.current_weather.weathercode;
      const desc = WMO_CODES_IT[code] || 'variabile';

      weatherCache = {
        temp,
        description: desc,
        city: resolvedCity,
        updatedAt: Date.now()
      };

      if (badge) {
        badge.textContent = `${temp}°C · ${resolvedCity}`;
        badge.hidden = false;
      }
      return weatherCache;
    }
  } catch (err) {
    console.warn('Meteo non disponibile:', err);
  }
  return null;
}

export async function getSpokenWeather(cityName = '') {
  const fresh = Date.now() - weatherCache.updatedAt < 10 * 60 * 1000;
  const data = fresh && weatherCache.temp !== null ? weatherCache : await fetchLocalWeather(cityName);
  if (!data || data.temp === null) {
    return 'Mi dispiace, al momento non riesco a recuperare le previsioni meteo.';
  }
  return `A ${data.city} ci sono ${data.temp} gradi con ${data.description}.`;
}

function getCurrentPositionSafe() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocalizzazione non supportata'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => reject(err),
      { timeout: 6000, maximumAge: 300000 }
    );
  });
}
