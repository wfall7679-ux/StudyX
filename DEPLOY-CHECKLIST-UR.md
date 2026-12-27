# StudyX — آسان اپ ڈیٹ گائیڈ

1. پہلے اپنے موجودہ GitHub repository کا ZIP backup محفوظ کر لیں۔
2. نئی ZIP کھولیں اور اندر موجود `StudyX-main` فولڈر کی تمام فائلیں GitHub repository کے root میں اپ لوڈ کریں۔ `StudyX-main` کے اندر ایک اور `StudyX-main` فولڈر نہ بنائیں۔
3. Netlify میں Build command `npm run build` اور Publish directory `dist` رکھیں۔
4. Supabase میں پہلے سے موجود project ہی استعمال کریں؛ نیا project بنانے یا پرانا database حذف کرنے کی ضرورت نہیں۔
5. پہلے `supabase/migrations/202612270001_studyx_growth_modules.sql` چلائیں (Journey، Habits، Achievements اور Marketplace)۔
6. پھر `supabase/migrations/202612270002_visual_study_lounges.sql` چلائیں۔ یہ visual room wallpapers، shared room tasks، coin wallet، daily coin reward اور secure gifts بناتی ہے۔
7. Deploy کے بعد Google login، email login، dashboard، room creation، wallpaper click، room tasks، music اور gift wallet چیک کریں۔

**اہم:** یہ ZIP آپ کے GitHub/Netlify کی جگہ خود سے فائلیں upload یا Supabase SQL خودکار طور پر run نہیں کر سکتی۔ آپ کو اوپر کے steps کرنے ہوں گے۔ موجودہ database data محفوظ رکھنے کے لیے کوئی پرانی table delete یا reset نہ کریں۔

**کیمرہ:** StudyX میں camera/video-call feature شامل نہیں کیا گیا۔ موجودہ Study Rooms اس release میں text-based ہیں؛ live microphone calling کے لیے الگ محفوظ WebRTC implementation درکار ہے۔
