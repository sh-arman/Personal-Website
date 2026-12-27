-- Adds the authors and citations that were missing when the database was first filled. Papers that already have authors are left alone.

UPDATE publications SET
  authors = '["Shajedul Hasan Arman","Omar Faruque Siyam","Tasnim Anam Tusti","Zaman Mohammad Rafsun","Khalid Abdullah Fahim"]',
  bibtex = '@misc{arman2026state,
  title = {{A State-of-the-Art Review on Multimodal Deep Learning for Medical Diagnosis: Integrating Text and Image}},
  author = {Arman, Shajedul Hasan and Siyam, Omar Faruque and Tusti, Tasnim Anam and Rafsun, Zaman Mohammad and Fahim, Khalid Abdullah},
  howpublished = {Preprint, Research Square},
  year = {2026},
  doi = {10.21203/rs.3.rs-9658144/v1}
}',
  published_data = json_set(published_data, '$.authors', json('["Shajedul Hasan Arman","Omar Faruque Siyam","Tasnim Anam Tusti","Zaman Mohammad Rafsun","Khalid Abdullah Fahim"]'), '$.bibtex', '@misc{arman2026state,
  title = {{A State-of-the-Art Review on Multimodal Deep Learning for Medical Diagnosis: Integrating Text and Image}},
  author = {Arman, Shajedul Hasan and Siyam, Omar Faruque and Tusti, Tasnim Anam and Rafsun, Zaman Mohammad and Fahim, Khalid Abdullah},
  howpublished = {Preprint, Research Square},
  year = {2026},
  doi = {10.21203/rs.3.rs-9658144/v1}
}')
WHERE id = '90bef656-d254-5bdb-a358-780f6018514a' AND authors = '[]';

UPDATE publications SET
  authors = '["Tanvir Mahtab Khan","Md. Atik Shams","Most. Marzia Khatun","Tahmid Ahamed","Manjuara Akter","Shajedul Hasan Arman","Mirza Md. Shakil","Hafiz Al Asad","Sheikh Rashel Al Ahmed"]',
  bibtex = '@article{khan2026investigating,
  title = {{Investigating the Impact of Non-Ideal Conditions on the Performance of an {RbGeI$_3$} Perovskite Solar Cell Through a Combination of SCAPS-1D, Machine Learning and Deep Learning Approaches}},
  author = {Khan, Tanvir Mahtab and Shams, Md. Atik and Marzia Khatun, Most. and Ahamed, Tahmid and Akter, Manjuara and Arman, Shajedul Hasan and Shakil, Mirza Md. and Asad, Hafiz Al and Ahmed, Sheikh Rashel Al},
  journal = {Materials Advances},
  volume = {7},
  number = {7},
  pages = {3800--3821},
  year = {2026},
  publisher = {The Royal Society of Chemistry},
  doi = {10.1039/D5MA01427A}
}',
  title = 'Investigating the Impact of Non-Ideal Conditions on the Performance of an RbGeI₃ Perovskite Solar Cell Through a Combination of SCAPS-1D, Machine Learning and Deep Learning Approaches',
  published_data = json_set(published_data, '$.authors', json('["Tanvir Mahtab Khan","Md. Atik Shams","Most. Marzia Khatun","Tahmid Ahamed","Manjuara Akter","Shajedul Hasan Arman","Mirza Md. Shakil","Hafiz Al Asad","Sheikh Rashel Al Ahmed"]'), '$.bibtex', '@article{khan2026investigating,
  title = {{Investigating the Impact of Non-Ideal Conditions on the Performance of an {RbGeI$_3$} Perovskite Solar Cell Through a Combination of SCAPS-1D, Machine Learning and Deep Learning Approaches}},
  author = {Khan, Tanvir Mahtab and Shams, Md. Atik and Marzia Khatun, Most. and Ahamed, Tahmid and Akter, Manjuara and Arman, Shajedul Hasan and Shakil, Mirza Md. and Asad, Hafiz Al and Ahmed, Sheikh Rashel Al},
  journal = {Materials Advances},
  volume = {7},
  number = {7},
  pages = {3800--3821},
  year = {2026},
  publisher = {The Royal Society of Chemistry},
  doi = {10.1039/D5MA01427A}
}', '$.title', 'Investigating the Impact of Non-Ideal Conditions on the Performance of an RbGeI₃ Perovskite Solar Cell Through a Combination of SCAPS-1D, Machine Learning and Deep Learning Approaches')
WHERE id = '16e14c15-d761-5c4e-9899-fe9937102313' AND authors = '[]';

UPDATE publications SET
  authors = '["Munshaibur Rahman Mahin","Shajedul Hasan Arman","Omar Faruque Siyam","Most. Sonia Islam","Sharmin Akter Liza","Nur Nabi Rahman"]',
  bibtex = '@inproceedings{mahin2026revolutionizing,
  title = {{Revolutionizing Healthcare Documentation with NLP: From Clinical Interaction to Structured Record}},
  author = {Mahin, Munshaibur Rahman and Arman, Shajedul Hasan and Siyam, Omar Faruque and Islam, Most. Sonia and Liza, Sharmin Akter and Rahman, Nur Nabi},
  booktitle = {2026 IEEE 2nd International Conference on Quantum Photonics, Artificial Intelligence \& Networking (QPAIN)},
  pages = {1--6},
  year = {2026},
  organization = {IEEE},
  doi = {10.1109/QPAIN69676.2026.11546253}
}',
  published_data = json_set(published_data, '$.authors', json('["Munshaibur Rahman Mahin","Shajedul Hasan Arman","Omar Faruque Siyam","Most. Sonia Islam","Sharmin Akter Liza","Nur Nabi Rahman"]'), '$.bibtex', '@inproceedings{mahin2026revolutionizing,
  title = {{Revolutionizing Healthcare Documentation with NLP: From Clinical Interaction to Structured Record}},
  author = {Mahin, Munshaibur Rahman and Arman, Shajedul Hasan and Siyam, Omar Faruque and Islam, Most. Sonia and Liza, Sharmin Akter and Rahman, Nur Nabi},
  booktitle = {2026 IEEE 2nd International Conference on Quantum Photonics, Artificial Intelligence \& Networking (QPAIN)},
  pages = {1--6},
  year = {2026},
  organization = {IEEE},
  doi = {10.1109/QPAIN69676.2026.11546253}
}')
WHERE id = '2fdf370c-e684-52b9-be65-dd3c8c1ade63' AND authors = '[]';

UPDATE publications SET
  authors = '["Moinul Hossain","Sadia Afrin Promi","Shajedul Hasan Arman","Afsana Rabeya","Md Sadi Al Huda","Tahmid Enam Shrestha"]',
  bibtex = '@inproceedings{hossain2026exploring,
  title = {{Exploring Deep 3D U-Net Architectures for Automated Brain Tumor Segmentation: A Study on the BraTS Benchmark Dataset}},
  author = {Hossain, Moinul and Promi, Sadia Afrin and Arman, Shajedul Hasan and Rabeya, Afsana and Al Huda, Md Sadi and Shrestha, Tahmid Enam},
  booktitle = {International Conference on Intelligent Data Analysis and Applications (IDAA 2025)},
  pages = {101--115},
  year = {2026},
  organization = {Atlantis Press},
  doi = {10.2991/978-94-6239-664-7_9}
}',
  date = '2026',
  published_data = json_set(published_data, '$.authors', json('["Moinul Hossain","Sadia Afrin Promi","Shajedul Hasan Arman","Afsana Rabeya","Md Sadi Al Huda","Tahmid Enam Shrestha"]'), '$.bibtex', '@inproceedings{hossain2026exploring,
  title = {{Exploring Deep 3D U-Net Architectures for Automated Brain Tumor Segmentation: A Study on the BraTS Benchmark Dataset}},
  author = {Hossain, Moinul and Promi, Sadia Afrin and Arman, Shajedul Hasan and Rabeya, Afsana and Al Huda, Md Sadi and Shrestha, Tahmid Enam},
  booktitle = {International Conference on Intelligent Data Analysis and Applications (IDAA 2025)},
  pages = {101--115},
  year = {2026},
  organization = {Atlantis Press},
  doi = {10.2991/978-94-6239-664-7_9}
}', '$.date', '2026')
WHERE id = '3099cbaa-3f4a-516b-b3e5-ef3b5ab3edb1' AND authors = '[]';

UPDATE publications SET
  authors = '["Maisha Zaman","Mahfuja Akhter Mohona","Syed Minhaj Ahmad","Md Akhlakuzzaman","Md Shopon","Tahira Alam","Shajedul Hasan Arman"]',
  bibtex = '@article{zaman2026facial,
  title = {{Facial Attribute Prediction Using Knowledge Distillation}},
  author = {Zaman, Maisha and Mohona, Mahfuja Akhter and Ahmad, Syed Minhaj and Akhlakuzzaman, Md and Shopon, Md and Alam, Tahira and Arman, Shajedul Hasan},
  journal = {Engineering Proceedings},
  volume = {129},
  number = {1},
  year = {2026},
  publisher = {MDPI},
  pages = {31},
  doi = {10.3390/engproc2026129031}
}',
  date = '2026',
  published_data = json_set(published_data, '$.authors', json('["Maisha Zaman","Mahfuja Akhter Mohona","Syed Minhaj Ahmad","Md Akhlakuzzaman","Md Shopon","Tahira Alam","Shajedul Hasan Arman"]'), '$.bibtex', '@article{zaman2026facial,
  title = {{Facial Attribute Prediction Using Knowledge Distillation}},
  author = {Zaman, Maisha and Mohona, Mahfuja Akhter and Ahmad, Syed Minhaj and Akhlakuzzaman, Md and Shopon, Md and Alam, Tahira and Arman, Shajedul Hasan},
  journal = {Engineering Proceedings},
  volume = {129},
  number = {1},
  year = {2026},
  publisher = {MDPI},
  pages = {31},
  doi = {10.3390/engproc2026129031}
}', '$.date', '2026')
WHERE id = '3d4e3623-b3fb-583c-b461-ea731acc581f' AND authors = '[]';

UPDATE publications SET
  authors = '["Md. Mujahid Hasan","Afsana Siddika","Maria Akter Khushi","Salman Md Sultan","Tahira Alam","Shajedul Hasan Arman"]',
  bibtex = '@article{hasan2026dronedeep,
  title = {{DroneDeep RL (DDR): A Traffic Congestion Control Strategy Using Prioritization LLM Agent and Circular Deep Q-Network}},
  author = {Hasan, Md. Mujahid and Siddika, Afsana and Khushi, Maria Akter and Sultan, Salman Md and Alam, Tahira and Arman, Shajedul Hasan},
  journal = {Engineering Proceedings},
  volume = {129},
  number = {1},
  year = {2026},
  publisher = {MDPI},
  pages = {30},
  doi = {10.3390/engproc2026129030}
}',
  date = '2026',
  published_data = json_set(published_data, '$.authors', json('["Md. Mujahid Hasan","Afsana Siddika","Maria Akter Khushi","Salman Md Sultan","Tahira Alam","Shajedul Hasan Arman"]'), '$.bibtex', '@article{hasan2026dronedeep,
  title = {{DroneDeep RL (DDR): A Traffic Congestion Control Strategy Using Prioritization LLM Agent and Circular Deep Q-Network}},
  author = {Hasan, Md. Mujahid and Siddika, Afsana and Khushi, Maria Akter and Sultan, Salman Md and Alam, Tahira and Arman, Shajedul Hasan},
  journal = {Engineering Proceedings},
  volume = {129},
  number = {1},
  year = {2026},
  publisher = {MDPI},
  pages = {30},
  doi = {10.3390/engproc2026129030}
}', '$.date', '2026')
WHERE id = '6033ecf1-c0b8-5af8-a679-b5bba29cedbe' AND authors = '[]';

UPDATE publications SET
  authors = '["Munshaibur Rahman Mahin","Abdullah Al Prince","Arif Rahman Samad","Md Rajib Ahmed","Shajedul Hasan Arman","Md Mahadi Hasan"]',
  bibtex = '@inproceedings{mahin2025explainable,
  title = {{Explainable AI (XAI) Driven Neural--Machine Learning Ensemble for Business Customer Churn Prediction}},
  author = {Mahin, Munshaibur Rahman and Al Prince, Abdullah and Samad, Arif Rahman and Ahmed, Md Rajib and Arman, Shajedul Hasan and Hasan, Md Mahadi},
  booktitle = {2025 28th International Conference on Computer and Information Technology (ICCIT)},
  pages = {2563--2568},
  year = {2025},
  organization = {IEEE},
  doi = {10.1109/ICCIT68739.2025.11491640}
}',
  published_data = json_set(published_data, '$.authors', json('["Munshaibur Rahman Mahin","Abdullah Al Prince","Arif Rahman Samad","Md Rajib Ahmed","Shajedul Hasan Arman","Md Mahadi Hasan"]'), '$.bibtex', '@inproceedings{mahin2025explainable,
  title = {{Explainable AI (XAI) Driven Neural--Machine Learning Ensemble for Business Customer Churn Prediction}},
  author = {Mahin, Munshaibur Rahman and Al Prince, Abdullah and Samad, Arif Rahman and Ahmed, Md Rajib and Arman, Shajedul Hasan and Hasan, Md Mahadi},
  booktitle = {2025 28th International Conference on Computer and Information Technology (ICCIT)},
  pages = {2563--2568},
  year = {2025},
  organization = {IEEE},
  doi = {10.1109/ICCIT68739.2025.11491640}
}')
WHERE id = '751e2bf4-9a6f-56a8-a53f-39b00f81263c' AND authors = '[]';

UPDATE publications SET
  authors = '["Omar Faruque Siyam","Shajedul Hasan Arman","Mahzabin Binte Rahman","Jarin Sultana Asha","Md. Faishal Ahmed Rudro","Mohammad Yasin","Afiah Rahman"]',
  bibtex = '@misc{siyam2025interpretable,
  title = {{Interpretable Deep Learning for Symptom-Based Lung Cancer Prediction Using a 1D CNN Framework}},
  author = {Siyam, Omar Faruque and Arman, Shajedul Hasan and Rahman, Mahzabin Binte and Asha, Jarin Sultana and Rudro, Md. Faishal Ahmed and Yasin, Mohammad and Rahman, Afiah},
  howpublished = {Preprint, Zenodo},
  year = {2025},
  doi = {10.5281/zenodo.17428159}
}',
  published_data = json_set(published_data, '$.authors', json('["Omar Faruque Siyam","Shajedul Hasan Arman","Mahzabin Binte Rahman","Jarin Sultana Asha","Md. Faishal Ahmed Rudro","Mohammad Yasin","Afiah Rahman"]'), '$.bibtex', '@misc{siyam2025interpretable,
  title = {{Interpretable Deep Learning for Symptom-Based Lung Cancer Prediction Using a 1D CNN Framework}},
  author = {Siyam, Omar Faruque and Arman, Shajedul Hasan and Rahman, Mahzabin Binte and Asha, Jarin Sultana and Rudro, Md. Faishal Ahmed and Yasin, Mohammad and Rahman, Afiah},
  howpublished = {Preprint, Zenodo},
  year = {2025},
  doi = {10.5281/zenodo.17428159}
}')
WHERE id = '423ca5ba-b9c9-551c-aad2-5470e997f51e' AND authors = '[]';

UPDATE publications SET
  authors = '["Shajedul Hasan Arman","Omar Faruque Siyam","Md. Faishal Ahmed Rudro","Afiah Rahman"]',
  bibtex = '@misc{arman2025explainable,
  title = {{An Explainable Self-Supervised Learning Framework for Interpretable and Accurate Heart Disease Prediction Using EDA--SimCLR--SHAP Pipeline}},
  author = {Arman, Shajedul Hasan and Siyam, Omar Faruque and Rudro, Md. Faishal Ahmed and Rahman, Afiah},
  howpublished = {Preprint, Research Square},
  year = {2025},
  doi = {10.21203/rs.3.rs-7890495/v1}
}',
  published_data = json_set(published_data, '$.authors', json('["Shajedul Hasan Arman","Omar Faruque Siyam","Md. Faishal Ahmed Rudro","Afiah Rahman"]'), '$.bibtex', '@misc{arman2025explainable,
  title = {{An Explainable Self-Supervised Learning Framework for Interpretable and Accurate Heart Disease Prediction Using EDA--SimCLR--SHAP Pipeline}},
  author = {Arman, Shajedul Hasan and Siyam, Omar Faruque and Rudro, Md. Faishal Ahmed and Rahman, Afiah},
  howpublished = {Preprint, Research Square},
  year = {2025},
  doi = {10.21203/rs.3.rs-7890495/v1}
}')
WHERE id = 'b605745a-f510-5610-b920-5d8c7201702b' AND authors = '[]';

UPDATE publications SET
  authors = '["Md. Faishal Ahmed Rudro","Omar Faruque Siyam","Shajedul Hasan Arman","Anzim Hasan Nabil","Nur Nabi Rahman","Afiah Rahman"]',
  bibtex = '@misc{rudro2025towards,
  title = {{Towards Explainable Breast Cancer Classification Using SimCLR-Based Self-Supervised Representation Learning}},
  author = {Rudro, Md. Faishal Ahmed and Siyam, Omar Faruque and Arman, Shajedul Hasan and Nabil, Anzim Hasan and Rahman, Nur Nabi and Rahman, Afiah},
  howpublished = {Preprint, Research Square},
  year = {2025},
  doi = {10.21203/rs.3.rs-7812447/v1}
}',
  published_data = json_set(published_data, '$.authors', json('["Md. Faishal Ahmed Rudro","Omar Faruque Siyam","Shajedul Hasan Arman","Anzim Hasan Nabil","Nur Nabi Rahman","Afiah Rahman"]'), '$.bibtex', '@misc{rudro2025towards,
  title = {{Towards Explainable Breast Cancer Classification Using SimCLR-Based Self-Supervised Representation Learning}},
  author = {Rudro, Md. Faishal Ahmed and Siyam, Omar Faruque and Arman, Shajedul Hasan and Nabil, Anzim Hasan and Rahman, Nur Nabi and Rahman, Afiah},
  howpublished = {Preprint, Research Square},
  year = {2025},
  doi = {10.21203/rs.3.rs-7812447/v1}
}')
WHERE id = '354e354a-b205-55f6-b64a-3559eadb6edd' AND authors = '[]';

UPDATE publications SET
  authors = '["Md. Faishal Ahmed Rudro","Shajedul Hasan Arman","Omar Faruque Siyam","Nur Nabi Rahman","Anzim Hasan Nabil","Afiah Rahman","Zannatul Ferdus"]',
  bibtex = '@misc{rudro2025explainable,
  title = {{An Explainable SSL-Based Model for Robust Multi-Class Brain Tumor Classification from MRI Images}},
  author = {Rudro, Md. Faishal Ahmed and Arman, Shajedul Hasan and Siyam, Omar Faruque and Rahman, Nur Nabi and Nabil, Anzim Hasan and Rahman, Afiah and Ferdus, Zannatul},
  howpublished = {Preprint, Research Square},
  year = {2025},
  doi = {10.21203/rs.3.rs-7725530/v1}
}',
  published_data = json_set(published_data, '$.authors', json('["Md. Faishal Ahmed Rudro","Shajedul Hasan Arman","Omar Faruque Siyam","Nur Nabi Rahman","Anzim Hasan Nabil","Afiah Rahman","Zannatul Ferdus"]'), '$.bibtex', '@misc{rudro2025explainable,
  title = {{An Explainable SSL-Based Model for Robust Multi-Class Brain Tumor Classification from MRI Images}},
  author = {Rudro, Md. Faishal Ahmed and Arman, Shajedul Hasan and Siyam, Omar Faruque and Rahman, Nur Nabi and Nabil, Anzim Hasan and Rahman, Afiah and Ferdus, Zannatul},
  howpublished = {Preprint, Research Square},
  year = {2025},
  doi = {10.21203/rs.3.rs-7725530/v1}
}')
WHERE id = '51804275-d52c-50c2-823d-13362fa542d7' AND authors = '[]';

UPDATE publications SET
  authors = '["Md. Faishal Ahmed Rudro","Afiah Rahman","Zannatul Ferdus","Nur Nabi Rahman","Shajedul Hasan Arman","Omar Faruque Siyam","Puspita Chowdhury","Zobayer Al Muhaimin"]',
  bibtex = '@misc{rudro2025gallnet,
  title = {{GallNet: An Explainable Deep Learning Model for Multi-Class Gallbladder Disease Classification Using Ultrasound Imaging}},
  author = {Rudro, Md. Faishal Ahmed and Rahman, Afiah and Ferdus, Zannatul and Rahman, Nur Nabi and Arman, Shajedul Hasan and Siyam, Omar Faruque and Chowdhury, Puspita and Al Muhaimin, Zobayer},
  howpublished = {Preprint, Research Square},
  year = {2025},
  doi = {10.21203/rs.3.rs-7625399/v1}
}',
  published_data = json_set(published_data, '$.authors', json('["Md. Faishal Ahmed Rudro","Afiah Rahman","Zannatul Ferdus","Nur Nabi Rahman","Shajedul Hasan Arman","Omar Faruque Siyam","Puspita Chowdhury","Zobayer Al Muhaimin"]'), '$.bibtex', '@misc{rudro2025gallnet,
  title = {{GallNet: An Explainable Deep Learning Model for Multi-Class Gallbladder Disease Classification Using Ultrasound Imaging}},
  author = {Rudro, Md. Faishal Ahmed and Rahman, Afiah and Ferdus, Zannatul and Rahman, Nur Nabi and Arman, Shajedul Hasan and Siyam, Omar Faruque and Chowdhury, Puspita and Al Muhaimin, Zobayer},
  howpublished = {Preprint, Research Square},
  year = {2025},
  doi = {10.21203/rs.3.rs-7625399/v1}
}')
WHERE id = 'a3111718-8d74-560a-86dd-e141136241e2' AND authors = '[]';

UPDATE publications SET
  authors = '["Md Abdul Karim","Md. Jahidul Islam Razin","Md Shopon","Tahira Alam","Jamim Hossain Chowdhury","Shajedul Hasan Arman"]',
  bibtex = '@inproceedings{karim2024automatic,
  title = {{Automatic Violence Detection Technique Using MobiNet}},
  author = {Karim, Md Abdul and Razin, Md. Jahidul Islam and Shopon, Md and Alam, Tahira and Chowdhury, Jamim Hossain and Arman, Shajedul Hasan},
  booktitle = {2024 IEEE 6th Eurasia Conference on Biomedical Engineering, Healthcare and Sustainability (ECBIOS)},
  pages = {266--270},
  year = {2024},
  organization = {IEEE},
  doi = {10.1109/ECBIOS61468.2024.10885412}
}',
  published_data = json_set(published_data, '$.authors', json('["Md Abdul Karim","Md. Jahidul Islam Razin","Md Shopon","Tahira Alam","Jamim Hossain Chowdhury","Shajedul Hasan Arman"]'), '$.bibtex', '@inproceedings{karim2024automatic,
  title = {{Automatic Violence Detection Technique Using MobiNet}},
  author = {Karim, Md Abdul and Razin, Md. Jahidul Islam and Shopon, Md and Alam, Tahira and Chowdhury, Jamim Hossain and Arman, Shajedul Hasan},
  booktitle = {2024 IEEE 6th Eurasia Conference on Biomedical Engineering, Healthcare and Sustainability (ECBIOS)},
  pages = {266--270},
  year = {2024},
  organization = {IEEE},
  doi = {10.1109/ECBIOS61468.2024.10885412}
}')
WHERE id = '58bad506-00e5-59fc-be17-6de7d71beb55' AND authors = '[]';
