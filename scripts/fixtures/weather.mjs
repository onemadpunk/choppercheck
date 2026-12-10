export const forecastNow=new Date().setUTCHours(12,0,0,0);
export const forecastFixture = (url,missingGusts=false) => {
  const time = Array.from({ length: 168 }, (_, index) => new Date(new Date(forecastNow).setUTCHours(0,0,0,0) + index * 3600_000).toISOString().slice(0,16));
  const values = { wind_speed_10m: 14, wind_gusts_10m: 20, wind_direction_10m: 240,
    wind_speed_80m: 18, wind_direction_80m: 240, wind_speed_950hPa: 20, wind_direction_950hPa: 250,
    wind_speed_850hPa: 25, wind_direction_850hPa: 260, temperature_950hPa: 5,
    freezing_level_height: 2000, temperature_2m: 9, dew_point_2m: 5, relative_humidity_2m: 70,
    visibility: 15000, precipitation: 0, showers: 0, cape: 0, weather_code: 1,
    pressure_msl: 1012, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 0,
    wave_height: 2, wave_period: 8, wave_direction: 240, sea_surface_temperature: 10,
    swell_wave_height: 1, swell_wave_period: 8, swell_wave_direction: 240 };
  const fields = (url.searchParams.get('hourly') || '').split(',');
  const models=(url.searchParams.get('models')||'').split(',').filter(Boolean);
  const sample=(field,index)=>field==='wind_gusts_10m'?(missingGusts?null:[20,48,65][Math.floor(index/24)%3]):values[field]??null;
  const point = () => ({ latitude: 60, longitude: -4, elevation: 0, hourly: Object.fromEntries([['time',time], ...fields.flatMap(field => [[field, time.map((_,i) => sample(field,i))],...models.map(model=>[`${field}_${model}`,time.map((_,i)=>sample(field,i))])])]),
    current: { time: forecastNow/1000, temperature_2m: 9, wind_speed_10m: 14, wind_direction_10m: 240, wind_gusts_10m: 20, visibility: 15000, pressure_msl: 1012 }, utc_offset_seconds: 0 });
  const count = (url.searchParams.get('latitude') || '').split(',').length;
  return count > 1 ? Array.from({ length: count }, point) : point();
};
