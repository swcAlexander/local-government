'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSession } from 'next-auth/react';
import type { Control, LeafletMouseEvent, Map as LeafletMap } from 'leaflet';
import type { MapPoint } from '@/libs/mapSettlement';
import styles from './page.module.scss'

const MapComponent = () => {
  const mapRef = useRef<LeafletMap | null>(null);
  const viewRef = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const interactedRef = useRef(false);
  const previousUserRef = useRef<string | null>(null);
  const drawControlRef = useRef<Control | null>(null);
  const saveControllerRef = useRef<AbortController | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [measurementPoints, setMeasurementPoints] = useState<any[]>([]);
  const [locationNotice, setLocationNotice] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [draftPoint, setDraftPoint] = useState<MapPoint | null>(null);
  const [savingPoint, setSavingPoint] = useState(false);
  const [pointNotice, setPointNotice] = useState('');
  const [drawingActive, setDrawingActive] = useState(false);
  const { data: session, status } = useSession();

  useEffect(() => {
    const L = require('leaflet');
    require('leaflet/dist/leaflet.css');
    require('leaflet-draw/dist/leaflet.draw.css');
    require('leaflet-measure/dist/leaflet-measure.css');
    require('leaflet-geometryutil');
    require('leaflet-draw');

    if (!mapRef.current) {
      const map: LeafletMap = L.map('map');
      mapRef.current = map;
      if (viewRef.current) {
        map.setView(viewRef.current.center, viewRef.current.zoom);
      } else {
        map.fitBounds([[44, 22], [52.5, 40.5]], { padding: [10, 10], maxZoom: 6 });
      }
      map.on('dragstart zoomstart', () => {
        interactedRef.current = true;
      });

  // Основні шари (різні стилі тла)
  const openStreetMap = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 30,
    detectRetina: true,
    attribution: '© OpenStreetMap'
  }).addTo(map);

  const topoMap = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 30,
    detectRetina: true,
    attribution: '© OpenTopoMap'
  });

  const satelliteMap = L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
    maxZoom: 30,
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    attribution: '© Google'
  });

  // Додавання меню для вибору шару
  const baseMaps = {
    "OpenStreetMap": openStreetMap,
    "Топографічна карта": topoMap,
    "Супутникова карта": satelliteMap
  };

  L.control.layers(baseMaps).addTo(map);

      L.Icon.Default.mergeOptions({
        iconUrl: '/marker-icon.png',
        iconRetinaUrl: '/marker-icon.png',
        shadowUrl: '/marker-shadow.png',
      });

      const drawnItems = new L.FeatureGroup();
      map.addLayer(drawnItems);

      const drawControl = new L.Control.Draw({
        edit: {
          featureGroup: drawnItems,
        },
        draw: {
          polygon: {
            allowIntersection: false,
            showArea: true,
          },
          polyline: {},
          circle: false,
          rectangle: {},
          marker: {},
        },
      });
      drawControlRef.current = drawControl;
      map.addControl(drawControl);
      map.on('draw:drawstart draw:editstart draw:deletestart', () => setDrawingActive(true));
      map.on('draw:drawstop draw:editstop draw:deletestop', () => setDrawingActive(false));

      map.on(L.Draw.Event.CREATED, (event: any) => {
        const layer = event.layer;
        drawnItems.addLayer(layer);

        if (event.layerType === 'marker') {
          layer
            .bindPopup('<b>Нова точка!</b><br>Координати: ' + layer.getLatLng())
            .openPopup();
        } else if (
          event.layerType === 'polygon' ||
          event.layerType === 'rectangle'
        ) {
          const area = L.GeometryUtil.geodesicArea(layer.getLatLngs()[0]);
          layer
            .bindPopup('<b>Площа:</b> ' + area.toFixed(2) + ' м²')
            .openPopup();
        } else if (event.layerType === 'polyline') {
          const length = layer
            .getLatLngs()
            .reduce((acc: number, point: any, index: number, arr: any[]) => {
              if (index === 0) return acc;
              return acc + point.distanceTo(arr[index - 1]);
            }, 0);
          layer
            .bindPopup('<b>Довжина:</b> ' + length.toFixed(2) + ' м')
            .openPopup();
        }
      });

      map.on(L.Draw.Event.EDITED, (event: any) => {
        event.layers.eachLayer((layer: any) => {
          layer.bindPopup("<b>Об'єкт змінено!</b>").openPopup();
        });
      });

      map.on(L.Draw.Event.DELETED, () => {
        alert("Об'єкт видалено!");
      });

      map.on('click', (e: any) => {
        if (measuring) {
          const latlng = e.latlng;
          setMeasurementPoints((prevPoints) => [...prevPoints, latlng]);
          L.marker(latlng)
            .addTo(map)
            .bindPopup('Точка: ' + latlng)
            .openPopup();
        }
      });
    }

    // Очищення при демонтажі компонента
    return () => {
      if (mapRef.current) {
        const center = mapRef.current.getCenter();
        viewRef.current = { center: [center.lat, center.lng], zoom: mapRef.current.getZoom() };
        mapRef.current.off(); // Видаляємо всі обробники подій
        mapRef.current.remove(); // Видаляємо карту
        mapRef.current = null; // Очищаємо посилання
        drawControlRef.current = null;
      }
    };
  }, [measuring]);

  useEffect(() => {
    if (status === 'loading') return;
    setLocationNotice('');
    const userId = status === 'authenticated' ? session?.user?.id ?? null : null;
    if (previousUserRef.current && previousUserRef.current !== userId) {
      saveControllerRef.current?.abort();
      saveControllerRef.current = null;
      setSavingPoint(false);
      setSelecting(false);
      setDraftPoint(null);
      setPointNotice('');
      viewRef.current = null;
      mapRef.current?.fitBounds([[44, 22], [52.5, 40.5]], { padding: [10, 10], maxZoom: 6 });
      interactedRef.current = false;
    }
    previousUserRef.current = userId;
    if (status !== 'authenticated' || !session?.user?.id) return;

    const controller = new AbortController();
    const loadSettlement = async () => {
      try {
        const response = await fetch('/api/map/settlement', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error(`Settlement lookup HTTP ${response.status}`);
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (result.status === 'found') {
          const canCenter = !interactedRef.current && Boolean(mapRef.current);
          if (canCenter) mapRef.current?.setView([result.latitude, result.longitude], 13);
          if (result.source === 'manual') {
            setLocationNotice(canCenter
              ? 'Автоматичний пошук недоступний або не дав результату. Використано резервну точку з профілю.'
              : 'Автоматичний пошук недоступний або не дав результату. У профілі є резервна точка.');
          }
        } else if (result.status === 'invalid') {
          setLocationNotice('Перевірте КАТОТТГ-код у профілі: він має містити UA та 17 цифр.');
        } else if (result.status === 'not-found') {
          setLocationNotice('Координати за кодом КАТОТТГ не знайдено у Wikidata.');
        } else if (result.status === 'ambiguous') {
          setLocationNotice('За кодом КАТОТТГ знайдено кілька координат. Перевірте код у профілі.');
        } else if (result.status !== 'missing') {
          throw new Error('Invalid settlement lookup response');
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Unable to load settlement coordinates', error);
        setLocationNotice('Не вдалося завантажити координати населеного пункту.');
      }
    };
    void loadSettlement();
    return () => controller.abort();
  }, [status, session?.user?.id]);

  useEffect(() => {
    if (!selecting || !mapRef.current) return;
    const map = mapRef.current;
    const drawControl = drawControlRef.current;
    if (drawControl) map.removeControl(drawControl);
    const selectPoint = (event: LeafletMouseEvent) => {
      if (!savingPoint) {
        setDraftPoint({ latitude: event.latlng.lat, longitude: event.latlng.lng });
      }
    };
    map.on('click', selectPoint);
    return () => {
      map.off('click', selectPoint);
      if (drawControl && mapRef.current === map) map.addControl(drawControl);
    };
  }, [selecting, measuring, savingPoint]);

  useEffect(() => {
    if (!selecting || !draftPoint || !mapRef.current) return;
    const L = require('leaflet');
    const marker = L.marker([draftPoint.latitude, draftPoint.longitude]).addTo(mapRef.current);
    return () => marker.remove();
  }, [selecting, draftPoint, measuring]);

  useEffect(() => () => saveControllerRef.current?.abort(), []);

  const saveManualPoint = async () => {
    if (!draftPoint || savingPoint) return;
    const controller = new AbortController();
    saveControllerRef.current = controller;
    setSavingPoint(true);
    setPointNotice('');
    try {
      const response = await fetch('/api/map/settlement', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftPoint),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        setPointNotice(data.error || 'Не вдалося зберегти резервну точку.');
        return;
      }
      setSelecting(false);
      setDraftPoint(null);
      setPointNotice('Резервну точку збережено. Вона використовуватиметься, якщо автоматичний пошук не дасть результату.');
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('Unable to save manual map point', error);
      setPointNotice('Не вдалося зберегти резервну точку.');
    } finally {
      if (!controller.signal.aborted) {
        saveControllerRef.current = null;
        setSavingPoint(false);
      }
    }
  };

  const toggleMeasurement = () => {
    setMeasuring((prev) => !prev);
    if (!measuring) {
      setMeasurementPoints([]);
      alert(
        'Клікніть на карту, щоб додати точки. Клацніть знову, щоб завершити вимірювання.'
      );
    } else {
      const totalDistance = measurementPoints.reduce((acc, point, index) => {
        if (index === 0) return acc;
        return acc + point.distanceTo(measurementPoints[index - 1]);
      }, 0);
      alert('Загальна відстань: ' + totalDistance.toFixed(2) + ' метри');
    }
  };

  return (
    <section className="container column">
      <h1 className="hidden">OpenStreetMap</h1>
      <div id="map" className={styles.map} style={{zIndex: 1 }}></div>
      {locationNotice && <p className={styles.notice} role="status">{locationNotice}</p>}
      {status === 'authenticated' && session?.user?.id && (
        <div className={styles.pointControls}>
          {!selecting ? (
            <button type="button" disabled={drawingActive} title={drawingActive ? 'Завершіть редагування на карті.' : undefined} onClick={() => {
              interactedRef.current = true;
              setPointNotice('');
              setDraftPoint(null);
              setSelecting(true);
            }}>
              Вибрати резервну точку
            </button>
          ) : (
            <>
              <p>Натисніть на карту або виберіть її центр. Точка використовується лише як запасна.</p>
              <button type="button" disabled={savingPoint} onClick={() => {
                const center = mapRef.current?.getCenter();
                if (center) setDraftPoint({ latitude: center.lat, longitude: center.lng });
              }}>
                Вибрати центр карти
              </button>
              {draftPoint && (
                <p>Вибрана точка: {draftPoint.latitude.toFixed(6)}, {draftPoint.longitude.toFixed(6)}</p>
              )}
              <button type="button" disabled={!draftPoint || savingPoint} onClick={saveManualPoint}>
                {savingPoint ? 'Збереження...' : 'Зберегти точку'}
              </button>
              <button type="button" disabled={savingPoint} onClick={() => {
                setSelecting(false);
                setDraftPoint(null);
                setPointNotice('');
              }}>
                Скасувати
              </button>
            </>
          )}
          {pointNotice && <p role="status">{pointNotice}</p>}
        </div>
      )}
      <button
        id="toggle-measure"
        className="hidden"
        onClick={toggleMeasurement}>
        {measuring ? 'Завершити вимірювання' : 'Почати вимірювання'}
      </button>
      <div id="measure-result" style={{ display: 'none' }}></div>
    </section>
  );
};

export default dynamic(() => Promise.resolve(MapComponent), { ssr: false });
