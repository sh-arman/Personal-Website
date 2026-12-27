export interface Figure { file: string; width: number; height: number; alt: string; video?: string }

/**
 * Pictures that come with the site, by the id of the paper or project they belong to: one figure from each
 * open-access paper, the recording from the DynamicMac website, and a screenshot of each application. A file chosen in the dashboard replaces them.
 */
export const figures: Record<string, Figure> = {
  '90bef656-d254-5bdb-a358-780f6018514a': { file: 'publications/multimodal-review.webp', width: 640, height: 445, alt: 'Diagram of the kinds of multimodal medical datasets that the review covers' },
  '3099cbaa-3f4a-516b-b3e5-ef3b5ab3edb1': { file: 'publications/3d-u-net.webp', width: 640, height: 315, alt: 'Workflow of the study, from the BraTS2020 scans to the evaluation of the 3D U-Net' },
  '3d4e3623-b3fb-583c-b461-ea731acc581f': { file: 'publications/facial-attributes.webp', width: 640, height: 382, alt: 'Training loss, age error, and gender and race accuracy by epoch' },
  '6033ecf1-c0b8-5af8-a679-b5bba29cedbe': { file: 'publications/dronedeep.webp', width: 640, height: 357, alt: 'System architecture, from the video streams of each area to the traffic signal controller' },
  '423ca5ba-b9c9-551c-aad2-5470e997f51e': { file: 'publications/lung-cancer.webp', width: 640, height: 210, alt: 'Workflow of the study, from data collection to the 1D CNN and its evaluation' },
  'b605745a-f510-5610-b920-5d8c7201702b': { file: 'publications/heart-disease.webp', width: 640, height: 599, alt: 'Workflow of the study, from the patient data to model training and explanation' },
  '354e354a-b205-55f6-b64a-3559eadb6edd': { file: 'publications/breast-cancer.webp', width: 640, height: 615, alt: 'Architecture of the SimCLR-based model' },
  '51804275-d52c-50c2-823d-13362fa542d7': { file: 'publications/brain-tumor.webp', width: 640, height: 347, alt: 'Workflow of the study, from the MRI images to the SimCLR model and its explanations' },
  'a3111718-8d74-560a-86dd-e141136241e2': { file: 'publications/gallnet.webp', width: 640, height: 378, alt: 'Workflow of the study, from the ultrasound images to the GallNet model and its explanations' },
  '74a7e69c-243f-5a18-a0d0-cd86b29f3583': {
    file: 'projects/dynamicmac.webp', width: 960, height: 600,
    alt: 'DynamicMac open at the top of a Mac screen, with the calendar, mail and system cards',
    video: 'https://sh-arman.github.io/DynamicMac/assets/videos/hero.mp4',
  },
  '503f7e14-e1de-51d9-9c83-5d2d1f8eacd4': { file: 'projects/uvms.webp', width: 960, height: 600, alt: 'Sign-in page of the UGC Vehicle Management System, with the logo of the University Grants Commission of Bangladesh' },
  '2b0674f2-3c70-5bae-ae06-cfa0a1b8206e': { file: 'projects/sunetro.webp', width: 960, height: 600, alt: 'Sign-in page of the Sunetro Diagnostic Centre management system' },
  'c2f6be63-1815-543c-aa84-477eba5e53db': { file: 'projects/appointment-system.webp', width: 960, height: 600, alt: 'Appointment page of the website of Dr. M A Halim Khan, with a form for the date, the location and a message' },
  '0ee1559c-1de3-56b8-ba31-541b8273bb77': { file: 'projects/maxpro-mups.webp', width: 960, height: 600, alt: 'LiveCheck page for Maxpro MUPS, where a customer enters the code from the medicine strip' },
  '077732dc-818e-575b-8478-d6d46a623507': { file: 'projects/renata-rolac.webp', width: 960, height: 600, alt: 'Renata LiveCheck page, where a customer enters the code from the medicine strip' },
  '66089294-6bd1-5518-9342-ce80dceb5dc7': { file: 'projects/shaheen-food.webp', width: 960, height: 600, alt: 'LiveCheck page of Shaheen Food Suppliers, where a customer enters the code from a product' },
  '89cae735-513f-5564-ab56-7d15ff0be249': { file: 'projects/accu-chek.webp', width: 960, height: 600, alt: 'Accu-Chek LiveCheck page, where a customer enters the code from a blood glucose meter' },
};

/** The official UCF seal (from Wikimedia) and UAP's own logo, by institution. A logo chosen in the dashboard replaces them. */
export const logos: Record<string, { file: string; alt: string }> = {
  'University of Central Florida': { file: 'ucf-seal.webp', alt: 'University of Central Florida seal' },
  'University of Asia Pacific': { file: 'uap.webp', alt: 'University of Asia Pacific logo' },
};
