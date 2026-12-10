// T42: the privacy notice shipped with the product. The admin edits it per
// language in the settings; an empty stored text falls back to this template.
// It is plain text (shown with line breaks kept, never as HTML). The clinic is
// the data controller and must review it with its own legal counsel (PLAN §7).

const DEFAULT_PRIVACY_POLICY = {
  fr: `Politique de confidentialité

1. Responsable du traitement
La clinique qui exploite ce service de prise de rendez-vous est responsable du traitement de vos données. Ses coordonnées figurent en bas de chaque page.

2. Données collectées
Nous collectons uniquement : votre nom, votre adresse e-mail, votre numéro de téléphone (facultatif pour certains comptes), et l'historique de vos rendez-vous (médecin, date, heure, statut). Aucune donnée médicale (diagnostic, notes, documents) n'est enregistrée.

3. Finalités
Ces données servent à gérer vos rendez-vous, à vous envoyer vos tickets, confirmations, rappels et annulations, et à établir des statistiques internes.

4. Destinataires
Seul le personnel habilité de la clinique accède à vos données, dans la limite de ses fonctions. Elles ne sont ni vendues ni cédées à des tiers.

5. Durée de conservation
Un profil sans rendez-vous pendant la durée de conservation fixée par la clinique est anonymisé. Les sauvegardes sont conservées pour une durée limitée ; une anonymisation s'y répercute à leur expiration.

6. Vos droits
Vous pouvez consulter et corriger vos informations depuis votre profil, exporter vos données, et demander la suppression (anonymisation) de votre compte. Pour toute question, contactez la clinique.

7. Modifications
Toute nouvelle version de cette politique vous sera présentée et devra être acceptée avant votre prochaine réservation.`,
  en: `Privacy policy

1. Data controller
The clinic that runs this booking service is the controller of your data. Its contact details are shown at the bottom of every page.

2. Data we collect
We collect only: your name, your email address, your phone number (optional for some accounts), and the history of your appointments (doctor, date, time, status). No medical data (diagnosis, notes, documents) is stored.

3. Purposes
This data is used to manage your appointments, to send your tickets, confirmations, reminders and cancellations, and for internal statistics.

4. Recipients
Only authorized clinic staff can access your data, within the limits of their role. It is never sold or passed on to third parties.

5. Retention
A profile with no appointment during the retention period set by the clinic is anonymized. Backups are kept for a limited time; an anonymization reaches them as they expire.

6. Your rights
You can view and correct your details from your profile, export your data, and ask for your account to be deleted (anonymized). For any question, contact the clinic.

7. Changes
Any new version of this policy will be shown to you and must be accepted before your next booking.`,
  ar: `سياسة الخصوصية

1. المسؤول عن المعالجة
العيادة التي تشغّل خدمة حجز المواعيد هذه هي المسؤولة عن معالجة بياناتك. تجد بيانات الاتصال بها في أسفل كل صفحة.

2. البيانات التي نجمعها
نجمع فقط: اسمك، وبريدك الإلكتروني، ورقم هاتفك (اختياري لبعض الحسابات)، وسجل مواعيدك (الطبيب، التاريخ، الساعة، الحالة). لا نخزّن أي بيانات طبية (تشخيص، ملاحظات، وثائق).

3. أغراض المعالجة
تُستخدم هذه البيانات لإدارة مواعيدك، وإرسال تذاكرك وتأكيدات الحجز والتذكيرات والإلغاءات، ولإعداد إحصائيات داخلية.

4. من يطّلع على بياناتك
لا يطّلع على بياناتك إلا موظفو العيادة المخوّلون، في حدود مهامهم. لا تُباع بياناتك ولا تُنقل إلى أي طرف ثالث.

5. مدة الحفظ
يُجعل كل ملف لم يُسجَّل فيه أي موعد خلال مدة الحفظ التي تحددها العيادة مجهول الهوية. تُحفظ النسخ الاحتياطية لمدة محدودة، ويسري عليها إخفاء الهوية عند انتهاء صلاحيتها.

6. حقوقك
يمكنك الاطلاع على معلوماتك وتصحيحها من ملفك الشخصي، وتصدير بياناتك، وطلب حذف حسابك (إخفاء الهوية). لأي استفسار، تواصل مع العيادة.

7. التعديلات
ستُعرض عليك كل نسخة جديدة من هذه السياسة، ويجب قبولها قبل حجزك القادم.`,
};

const MAX_PRIVACY_POLICY_LENGTH = 20000;

module.exports = { DEFAULT_PRIVACY_POLICY, MAX_PRIVACY_POLICY_LENGTH };
