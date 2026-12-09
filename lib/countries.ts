// Continent and Vietnamese name for the countries uniscore returns (English names).
// Continent is used for the "near" (yellow) hint on nationality.

type Cont = "EU" | "SA" | "NA" | "AF" | "AS" | "OC";

const C: Record<string, [Cont, string?]> = {
  England: ["EU", "Anh"], Scotland: ["EU", "Scotland"], Wales: ["EU", "Xứ Wales"], "Northern Ireland": ["EU", "Bắc Ireland"],
  Ireland: ["EU", "Ireland"], "Republic of Ireland": ["EU", "Ireland"], France: ["EU", "Pháp"], Spain: ["EU", "Tây Ban Nha"],
  Portugal: ["EU", "Bồ Đào Nha"], Germany: ["EU", "Đức"], Italy: ["EU", "Ý"], Netherlands: ["EU", "Hà Lan"], Belgium: ["EU", "Bỉ"],
  Switzerland: ["EU", "Thụy Sĩ"], Austria: ["EU", "Áo"], Denmark: ["EU", "Đan Mạch"], Sweden: ["EU", "Thụy Điển"], Norway: ["EU", "Na Uy"],
  Finland: ["EU", "Phần Lan"], Iceland: ["EU", "Iceland"], Poland: ["EU", "Ba Lan"], "Czech Republic": ["EU", "Séc"], Czechia: ["EU", "Séc"],
  Slovakia: ["EU", "Slovakia"], Hungary: ["EU", "Hungary"], Romania: ["EU", "Romania"], Bulgaria: ["EU", "Bulgaria"], Greece: ["EU", "Hy Lạp"],
  Turkey: ["EU", "Thổ Nhĩ Kỳ"], "Türkiye": ["EU", "Thổ Nhĩ Kỳ"], Croatia: ["EU", "Croatia"], Serbia: ["EU", "Serbia"], Slovenia: ["EU", "Slovenia"],
  "Bosnia and Herzegovina": ["EU", "Bosnia"], "Bosnia & Herzegovina": ["EU", "Bosnia"], Montenegro: ["EU", "Montenegro"], "North Macedonia": ["EU", "Bắc Macedonia"],
  Albania: ["EU", "Albania"], Kosovo: ["EU", "Kosovo"], Ukraine: ["EU", "Ukraine"], Russia: ["EU", "Nga"], Belarus: ["EU", "Belarus"],
  Georgia: ["EU", "Gruzia"], Armenia: ["EU", "Armenia"], Azerbaijan: ["EU", "Azerbaijan"], Israel: ["EU", "Israel"], Cyprus: ["EU", "Síp"],
  Luxembourg: ["EU", "Luxembourg"], Estonia: ["EU", "Estonia"], Latvia: ["EU", "Latvia"], Lithuania: ["EU", "Litva"], Moldova: ["EU", "Moldova"],
  Malta: ["EU", "Malta"], Kazakhstan: ["EU", "Kazakhstan"],
  Brazil: ["SA", "Brazil"], Argentina: ["SA", "Argentina"], Uruguay: ["SA", "Uruguay"], Colombia: ["SA", "Colombia"], Chile: ["SA", "Chile"],
  Peru: ["SA", "Peru"], Ecuador: ["SA", "Ecuador"], Paraguay: ["SA", "Paraguay"], Venezuela: ["SA", "Venezuela"], Bolivia: ["SA", "Bolivia"],
  "United States": ["NA", "Mỹ"], USA: ["NA", "Mỹ"], Canada: ["NA", "Canada"], Mexico: ["NA", "Mexico"], "Costa Rica": ["NA", "Costa Rica"],
  Jamaica: ["NA", "Jamaica"], Panama: ["NA", "Panama"], Honduras: ["NA", "Honduras"], "El Salvador": ["NA", "El Salvador"], Guatemala: ["NA", "Guatemala"],
  Haiti: ["NA", "Haiti"], Curacao: ["NA", "Curaçao"], "Curaçao": ["NA", "Curaçao"], Suriname: ["SA", "Suriname"],
  Morocco: ["AF", "Ma-rốc"], Algeria: ["AF", "Algeria"], Tunisia: ["AF", "Tunisia"], Egypt: ["AF", "Ai Cập"], Nigeria: ["AF", "Nigeria"],
  Ghana: ["AF", "Ghana"], Senegal: ["AF", "Senegal"], "Ivory Coast": ["AF", "Bờ Biển Ngà"], "Côte d'Ivoire": ["AF", "Bờ Biển Ngà"], Cameroon: ["AF", "Cameroon"],
  Mali: ["AF", "Mali"], "Burkina Faso": ["AF", "Burkina Faso"], Guinea: ["AF", "Guinea"], "Guinea-Bissau": ["AF", "Guinea-Bissau"], Gabon: ["AF", "Gabon"],
  "DR Congo": ["AF", "CHDC Congo"], "Congo DR": ["AF", "CHDC Congo"], Congo: ["AF", "Congo"], Angola: ["AF", "Angola"], "South Africa": ["AF", "Nam Phi"],
  Zambia: ["AF", "Zambia"], Zimbabwe: ["AF", "Zimbabwe"], Kenya: ["AF", "Kenya"], Benin: ["AF", "Benin"], Togo: ["AF", "Togo"], "Cape Verde": ["AF", "Cape Verde"],
  Gambia: ["AF", "Gambia"], "Equatorial Guinea": ["AF", "Guinea Xích Đạo"], Mozambique: ["AF", "Mozambique"],
  Japan: ["AS", "Nhật Bản"], "South Korea": ["AS", "Hàn Quốc"], "Korea Republic": ["AS", "Hàn Quốc"], China: ["AS", "Trung Quốc"], Vietnam: ["AS", "Việt Nam"],
  Thailand: ["AS", "Thái Lan"], Indonesia: ["AS", "Indonesia"], Malaysia: ["AS", "Malaysia"], Philippines: ["AS", "Philippines"], Iran: ["AS", "Iran"],
  Iraq: ["AS", "Iraq"], "Saudi Arabia": ["AS", "Ả Rập Xê Út"], Qatar: ["AS", "Qatar"], "United Arab Emirates": ["AS", "UAE"], Uzbekistan: ["AS", "Uzbekistan"],
  Jordan: ["AS", "Jordan"], Syria: ["AS", "Syria"], India: ["AS", "Ấn Độ"],
  Australia: ["OC", "Úc"], "New Zealand": ["OC", "New Zealand"],
};

export const continent = (name: string): string => C[name]?.[0] ?? `?${name}`;
export const countryVi = (name: string): string => C[name]?.[1] ?? name;
