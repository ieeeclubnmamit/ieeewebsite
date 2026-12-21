const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const formatEventDate = (iso) => {
  const d = new Date(iso);
  if (!iso || isNaN(d.getTime())) {
    return { month: 'TBA', day: '--', year: '', displayDate: iso || 'Date TBA' };
  }
  return {
    month: MONTHS[d.getMonth()],
    day: String(d.getDate()).padStart(2, '0'),
    year: String(d.getFullYear()),
    displayDate: `${FULL[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`,
  };
};

/** True while the event hasn't started yet (same rule the page always used for Register vs. Details). */
export const isUpcomingNow = (event) => (event?.parsedDate ?? new Date(event?.date || 0)) >= new Date();

export const posterOf = (event) => {
  const url = event.image || event.poster || event.posterImage;
  return url && url !== 'null' ? url : null;
};

export const venueOf = (event) => event.venue || event.location || 'NMAMIT Campus';
