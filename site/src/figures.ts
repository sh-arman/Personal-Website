/** One figure from each open-access paper, by publication id. An image chosen in the dashboard replaces it. */
export const figures: Record<string, { file: string; width: number; height: number; alt: string }> = {
  '90bef656-d254-5bdb-a358-780f6018514a': { file: 'multimodal-review.webp', width: 640, height: 445, alt: 'Diagram of the kinds of multimodal medical datasets that the review covers' },
  '3099cbaa-3f4a-516b-b3e5-ef3b5ab3edb1': { file: '3d-u-net.webp', width: 640, height: 315, alt: 'Workflow of the study, from the BraTS2020 scans to the evaluation of the 3D U-Net' },
  '3d4e3623-b3fb-583c-b461-ea731acc581f': { file: 'facial-attributes.webp', width: 640, height: 382, alt: 'Training loss, age error, and gender and race accuracy by epoch' },
  '6033ecf1-c0b8-5af8-a679-b5bba29cedbe': { file: 'dronedeep.webp', width: 640, height: 357, alt: 'System architecture, from the video streams of each area to the traffic signal controller' },
  '423ca5ba-b9c9-551c-aad2-5470e997f51e': { file: 'lung-cancer.webp', width: 640, height: 210, alt: 'Workflow of the study, from data collection to the 1D CNN and its evaluation' },
  'b605745a-f510-5610-b920-5d8c7201702b': { file: 'heart-disease.webp', width: 640, height: 599, alt: 'Workflow of the study, from the patient data to model training and explanation' },
  '354e354a-b205-55f6-b64a-3559eadb6edd': { file: 'breast-cancer.webp', width: 640, height: 615, alt: 'Architecture of the SimCLR-based model' },
  '51804275-d52c-50c2-823d-13362fa542d7': { file: 'brain-tumor.webp', width: 640, height: 347, alt: 'Workflow of the study, from the MRI images to the SimCLR model and its explanations' },
  'a3111718-8d74-560a-86dd-e141136241e2': { file: 'gallnet.webp', width: 640, height: 378, alt: 'Workflow of the study, from the ultrasound images to the GallNet model and its explanations' },
};
