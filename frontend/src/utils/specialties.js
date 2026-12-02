export const SPECIALTIES = [
  "Dental",
  "Children",
  "Cardiology",
  "Opthalmology"
];

export const getSpecialtyLabel = (specialty, translate) =>
  translate(`specialties.${specialty}`, { defaultValue: specialty });
