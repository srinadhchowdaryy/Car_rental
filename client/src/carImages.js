const modelPhotos = {
  'maruti suzuki swift dzire': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e7/Suzuki_Dzire_II_1.2_GLX_Hybrid_Arctic_White_Pearl.jpg/960px-Suzuki_Dzire_II_1.2_GLX_Hybrid_Arctic_White_Pearl.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Suzuki_Dzire_II_1.2_GLX_Hybrid_Arctic_White_Pearl.jpg',
  },
  'hyundai creta': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/21/2024_Hyundai_Creta_1.5_MPi_SX%28O%29_%28India%29_front_view.png/960px-2024_Hyundai_Creta_1.5_MPi_SX%28O%29_%28India%29_front_view.png',
    source: 'https://commons.wikimedia.org/wiki/File:2024_Hyundai_Creta_1.5_MPi_SX(O)_(India)_front_view.png',
  },
  'toyota innova crysta': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/36/Toyota_Innova_Zenix_2.0_V_%28III%29_%E2%80%93_f_22032025.jpg/960px-Toyota_Innova_Zenix_2.0_V_%28III%29_%E2%80%93_f_22032025.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Toyota_Innova_Zenix_2.0_V_(III)_–_f_22032025.jpg',
  },
  'tata nexon ev': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/25/Tata_Nexon_Blue_Dual_Tone.jpg/960px-Tata_Nexon_Blue_Dual_Tone.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Tata_Nexon_Blue_Dual_Tone.jpg',
  },
  'maruti suzuki baleno': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/2017_Suzuki_Baleno_SZ3_Dualjet_1.2_Front.jpg/960px-2017_Suzuki_Baleno_SZ3_Dualjet_1.2_Front.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:2017_Suzuki_Baleno_SZ3_Dualjet_1.2_Front.jpg',
  },
  'mahindra xuv700': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/2021_Mahindra_XUV700_2.2_AX7_%28India%29_front_view.png/960px-2021_Mahindra_XUV700_2.2_AX7_%28India%29_front_view.png',
    source: 'https://commons.wikimedia.org/wiki/File:2021_Mahindra_XUV700_2.2_AX7_(India)_front_view.png',
  },
  'hyundai i20': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ea/Hyundai_i20_%28III%2C_Facelift%29_%E2%80%93_f_11102025.jpg/960px-Hyundai_i20_%28III%2C_Facelift%29_%E2%80%93_f_11102025.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Hyundai_i20_(III,_Facelift)_–_f_11102025.jpg',
  },
  'hyundai verna': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/2019_Hyundai_Accent_1.6L%2C_front_10.8.19.jpg/960px-2019_Hyundai_Accent_1.6L%2C_front_10.8.19.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:2019_Hyundai_Accent_1.6L,_front_10.8.19.jpg',
  },
  'toyota innova hycross': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/36/Toyota_Innova_Zenix_2.0_V_%28III%29_%E2%80%93_f_22032025.jpg/960px-Toyota_Innova_Zenix_2.0_V_%28III%29_%E2%80%93_f_22032025.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Toyota_Innova_Zenix_2.0_V_(III)_–_f_22032025.jpg',
  },
  'honda city': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e7/Honda_City_1.5_i-VTEC_V_%28VIII%2C_Facelift%29_%E2%80%93_f_22032025.jpg/960px-Honda_City_1.5_i-VTEC_V_%28VIII%2C_Facelift%29_%E2%80%93_f_22032025.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Honda_City_1.5_i-VTEC_V_(VIII,_Facelift)_–_f_22032025.jpg',
  },
  'kia carens': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/2016_Kia_Rondo_LX_Value_in_Sterling_Metallic%2C_Front_Right%2C_05-18-2023.jpg/960px-2016_Kia_Rondo_LX_Value_in_Sterling_Metallic%2C_Front_Right%2C_05-18-2023.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:2016_Kia_Rondo_LX_Value_in_Sterling_Metallic,_Front_Right,_05-18-2023.jpg',
  },
  'tata punch': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1e/2021_Tata_Punch_Creative_%28India%29_front_view_01.png/960px-2021_Tata_Punch_Creative_%28India%29_front_view_01.png',
    source: 'https://commons.wikimedia.org/wiki/File:2021_Tata_Punch_Creative_(India)_front_view_01.png',
  },
  'maruti suzuki ertiga': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f9/Suzuki_Ertiga_NC_FL_1.5_GLX_Hybrid_Snow_White_Pearl.jpg/960px-Suzuki_Ertiga_NC_FL_1.5_GLX_Hybrid_Snow_White_Pearl.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Suzuki_Ertiga_NC_FL_1.5_GLX_Hybrid_Snow_White_Pearl.jpg',
  },
  'toyota glanza': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/96/2017_Suzuki_Baleno_SZ3_Dualjet_1.2_Front.jpg/960px-2017_Suzuki_Baleno_SZ3_Dualjet_1.2_Front.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:2017_Suzuki_Baleno_SZ3_Dualjet_1.2_Front.jpg',
  },
  'mahindra thar': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/Mahindra_Thar_SUV_in_%22Red_Rage%22_color_at_Ashiana_Brahmanda%2C_East_Singbhum_India_%28Ank_Kumar%2C_Infosys_limited%29_02_%28cropped%29.jpg/960px-Mahindra_Thar_SUV_in_%22Red_Rage%22_color_at_Ashiana_Brahmanda%2C_East_Singbhum_India_%28Ank_Kumar%2C_Infosys_limited%29_02_%28cropped%29.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:Mahindra_Thar_SUV_in_%22Red_Rage%22_color_at_Ashiana_Brahmanda,_East_Singhbhum_India_(Ank_Kumar,_Infosys_limited)_02_(cropped).jpg',
  },
  'force traveller': {
    src: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/13/IMG-20190215-WA0015.jpg/960px-IMG-20190215-WA0015.jpg',
    source: 'https://commons.wikimedia.org/wiki/File:IMG-20190215-WA0015.jpg',
  },
};

function normalize(value) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getCarPhoto(car) {
  if (car.photo_url) return { src: car.photo_url, source: null };
  return modelPhotos[normalize(`${car.brand} ${car.model}`)] ?? null;
}
