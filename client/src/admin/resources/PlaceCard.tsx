import { useRecordContext } from 'react-admin';
import { MapPin } from 'lucide-react';
import { apiUrl } from '../../api';
import { categoryNames, statusNames } from '../dataProvider';

export function PlaceCardBody() {
  const place = useRecordContext();
  if (!place) return null;
  const coordinates = Number.isFinite(place.lat) && Number.isFinite(place.lon)
    ? [place.lat, place.lon].map(value => value.toFixed(6)).join(', ') : null;
  const details = [
    ['Короткое название', place.shortTitle !== place.title && place.shortTitle],
    ['Категория', categoryNames[place.category] || place.category],
    ['Координаты', coordinates],
    ['Автор', place.authorName],
    ['Электронная почта', place.authorEmail],
    ['Причина отклонения', place.status === 'rejected' && place.rejectReason],
  ];
  const descriptions = [
    { title: 'Сегодня', text: place.today?.desc || place.descriptionToday, image: place.images?.today },
    { title: 'Что было раньше', text: place.history?.desc || place.descriptionHistory, image: place.images?.history },
  ];
  return (
    <article className="adm-place">
      <header>
        <h2>{place.title}</h2>
        <span className={`adm-tag ${place.status}`}>{statusNames[place.status]}</span>
      </header>
      <p><MapPin size={18} />{place.address}</p>
      <dl>
        {details.map(([label, value]) => value && (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {descriptions.map(({ title, text, image }) => (text || image) && (
        <section key={title}>
          <h3>{title}</h3>
          {text && <p>{text}</p>}
          {image && <img src={apiUrl(image)} alt={`${place.title} — ${title}`} />}
        </section>
      ))}
    </article>
  );
}
