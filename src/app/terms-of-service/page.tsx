'use client';

import Footer from '@/components/Footer';
import { useLanguage } from '@/contexts/LanguageContext';

type Bilingual = { en: string; kr: string };

function L({ s, isEn }: { s: Bilingual; isEn: boolean }) {
  return <>{s[isEn ? 'en' : 'kr']}</>;
}

const COPY = {
  title: { en: 'Terms of Service', kr: '이용약관' },
  lastUpdated: {
    en: 'Effective: December 1, 2026',
    kr: '시행일: 2026년 12월 1일',
  },
  intro: {
    en: 'Travel in Your Pocket ("TiP") is a travel concierge service operated by Paris Class Co., Ltd. (주식회사 파리클래스, the "Company"). These Terms of Service ("Terms") set out the conditions for using the TiP website, app and related services (the "Service"). By using the Service, you agree to these Terms.',
    kr: 'Travel in Your Pocket(이하 "TiP")은 주식회사 파리클래스(이하 "회사")가 운영하는 여행 컨시어지 서비스입니다. 본 이용약관(이하 "약관")은 TiP 웹사이트, 앱 및 관련 서비스(이하 "서비스")의 이용 조건을 정합니다. 서비스를 이용하시면 본 약관에 동의하는 것으로 봅니다.',
  },
  sections: [
    {
      heading: { en: '1. Eligibility', kr: '1. 이용 자격' },
      body: {
        en: 'The Service is intended for people who can enter into contracts under applicable law. A minor needs the consent of a legal guardian, as required by applicable law, to make a paid booking.',
        kr: '서비스는 관계 법령에 따라 스스로 계약을 체결할 수 있는 분을 대상으로 합니다. 미성년자가 유료 예약을 하려면 관계 법령에 따라 법정대리인의 동의가 필요합니다.',
      },
    },
    {
      heading: { en: '2. The Service', kr: '2. 서비스' },
      body: {
        en: 'TiP provides AI-powered travel recommendations and itinerary suggestions, booking support for hotels and travel services, and consultations with a dedicated concierge. An AI recommendation or an initial quote does not mean a booking is confirmed.\n\nWe may change or discontinue parts of the Service, and we will give advance notice of significant changes.',
        kr: 'TiP는 AI 기반 여행 추천과 일정 제안, 호텔·여행 서비스 예약 지원, 전담 컨시어지 상담을 제공합니다. AI 추천이나 초기 견적은 예약 확정을 의미하지 않습니다.\n\n회사는 서비스의 일부를 변경하거나 중단할 수 있으며, 중요한 변경은 미리 안내합니다.',
      },
    },
    {
      heading: { en: '3. Your Account', kr: '3. 계정' },
      body: {
        en: 'Members must provide accurate account information and keep their sign-in details secure. If you notice any unauthorized use of your account, please let our customer service team know.',
        kr: '회원은 정확한 계정 정보를 제공하고 로그인 정보를 안전하게 관리하며, 무단 사용을 발견한 경우 고객센터에 알려야 합니다.',
      },
    },
    {
      heading: { en: '4. Bookings, Payments and Exchange Rates', kr: '4. 예약·결제·환율' },
      body: {
        en: 'Before you confirm a booking, we tell you the amount and currency you will pay, any taxes and fees, and any charges payable separately on site. If the quote currency differs from the payment currency, we tell you the exchange rate or how it is calculated, and the final amount, before you pay. The payment method and payment processor are shown in the payment details for each booking.',
        kr: '고객은 예약을 확정하기 전에 해당 예약의 결제 금액과 통화, 세금·수수료 및 현지에서 별도로 납부할 비용을 안내받습니다. 견적 통화와 실제 결제 통화가 다르면 적용 환율 또는 산정 기준과 최종 결제 금액을 결제 전에 안내합니다. 결제 방법과 결제 처리사는 해당 결제 안내에서 확인할 수 있습니다.',
      },
    },
    {
      heading: { en: '5. Changes, Cancellations and Refunds', kr: '5. 변경·취소·환불' },
      body: {
        en: 'Before a booking is confirmed, we tell you its free-cancellation deadline and the time zone it uses, any change, cancellation or no-show charges, and the prepayment and refund conditions. You can request a change, cancellation or refund by emailing our customer service team. Nothing in these Terms or in the conditions of an individual booking limits your rights as a consumer under applicable law.',
        kr: '예약별 무료 취소 마감일과 기준 시간대, 변경·취소·노쇼 비용, 선결제 및 환불 조건은 예약 확정 전에 안내합니다. 변경·취소 및 환불 요청은 고객센터 이메일로 접수할 수 있습니다. 본 약관 또는 개별 예약 조건은 관계 법령에 따른 소비자의 권리를 제한하지 않습니다.',
      },
    },
    {
      heading: { en: '6. Membership', kr: '6. 멤버십' },
      body: {
        en: 'Membership benefits and conditions are as described on the Membership page, and only benefits currently in operation apply. We will give advance notice if they change.',
        kr: '멤버십 혜택과 이용 조건은 멤버십 페이지에 안내된 내용을 따르며, 현재 운영 중인 혜택만 적용됩니다. 혜택이 변경되는 경우 미리 안내합니다.',
      },
    },
    {
      heading: { en: '7. Intellectual Property', kr: '7. 지적 재산권' },
      body: {
        en: "Rights in the content and trademarks of the Service belong to the Company or to their respective rights holders. You may not reproduce, distribute, modify or create derivative works from them without the rights holder's prior consent.",
        kr: '콘텐츠와 상표의 권리는 회사 또는 해당 권리자에게 귀속됩니다. 권리자의 사전 동의 없이 복제, 배포, 수정하거나 2차적 저작물을 만들 수 없습니다.',
      },
    },
    {
      heading: {
        en: '8. User Conduct',
        kr: '8. 이용자 행위 규정',
      },
      body: {
        en: 'You agree not to:\n\n- Use the Service for any unlawful purpose\n- Attempt to gain unauthorized access to any part of the Service\n- Interfere with or disrupt the Service or servers\n- Upload malicious content or engage in harmful activities\n- Impersonate any person or entity\n- Scrape, mine, or extract data from the Service without permission\n\nWe reserve the right to suspend or terminate accounts that violate these terms.',
        kr: '귀하는 다음 행위를 하지 않을 것에 동의합니다:\n\n- 불법적인 목적으로 서비스 이용\n- 서비스의 어떤 부분에 대한 무단 접근 시도\n- 서비스 또는 서버 방해 또는 중단\n- 악성 콘텐츠 업로드 또는 유해한 활동 참여\n- 타인 또는 단체 사칭\n- 허가 없이 서비스에서 데이터 스크래핑, 마이닝 또는 추출\n\n당사는 본 약관을 위반하는 계정을 정지하거나 해지할 권리를 보유합니다.',
      },
    },
    {
      heading: { en: '9. Limitation of Liability', kr: '9. 책임의 제한' },
      body: {
        en: "The Company is not liable for damage arising from use of the Service unless it was caused by the Company's intent or negligence. This does not limit any liability the Company has, or any consumer right you have, under applicable law.",
        kr: '회사는 고의 또는 과실이 없는 한 서비스 이용과 관련하여 발생한 손해에 대해 책임을 지지 않습니다. 다만 이 조항은 관계 법령에 따라 회사가 부담하는 책임이나 소비자의 권리를 제한하지 않습니다.',
      },
    },
    {
      heading: { en: '10. Governing Law and Jurisdiction', kr: '10. 준거법 및 관할' },
      body: {
        en: 'These Terms are governed by the laws of the Republic of Korea. Disputes relating to the Service will be resolved by the court with jurisdiction under the Korean Civil Procedure Act.',
        kr: '본 약관은 대한민국 법률에 따라 해석됩니다. 서비스 이용과 관련한 분쟁은 민사소송법에 따른 관할 법원에서 해결합니다.',
      },
    },
    {
      heading: { en: '11. Changes to These Terms', kr: '11. 약관 변경' },
      body: {
        en: 'We may amend these Terms within the limits of applicable law. When we do, we post the changes and their effective date on this page before they take effect.',
        kr: '회사는 관계 법령을 위반하지 않는 범위에서 본 약관을 변경할 수 있으며, 변경 시 변경 내용과 시행일을 시행일 전에 이 페이지에 게시합니다.',
      },
    },
    {
      heading: { en: '12. Operator and Contact', kr: '12. 운영사 및 문의처' },
      body: {
        en: 'Paris Class Co., Ltd. (주식회사 파리클래스)\n59 Seocho-daero 77-gil, Seocho-gu, Seoul 06611, Republic of Korea\nBusiness registration no. 887-86-03126\nMail-order business report no. 2023-서울중구-1031\nEmail: travelmate@travelinyourpocket.com\nPhone: +82 2-6013-7775\n\nFor questions about the Service or your bookings, contact us by email or phone.',
        kr: '주식회사 파리클래스\n서울특별시 서초구 서초대로77길 59 (06611)\n사업자등록번호 887-86-03126\n통신판매업신고 2023-서울중구-1031\n이메일: travelmate@travelinyourpocket.com\n전화: 02-6013-7775\n\n서비스 이용 및 예약 관련 문의는 위 이메일 또는 전화로 접수하실 수 있습니다.',
      },
    },
  ],
};

export default function TermsOfServicePage() {
  const { lang } = useLanguage();
  const isEn = lang === 'en';

  return (
    <main className="bg-gray-light text-[#1A1A18]">
      {/* Hero */}
      <section className="bg-green-dark px-6 pb-16 pt-32 sm:px-10 lg:px-[100px]">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.28em] text-gold">
            <span className="block h-px w-8 bg-gold" />
            {isEn ? 'Legal' : '법률'}
          </div>
          <h1 className="mt-4 font-primary text-[clamp(2rem,4vw,3.5rem)] font-normal leading-[1.1] text-white">
            <L s={COPY.title} isEn={isEn} />
          </h1>
          <p className="mt-4 text-[13px] text-white/50">
            <L s={COPY.lastUpdated} isEn={isEn} />
          </p>
        </div>
      </section>

      {/* Content */}
      <section className="px-6 py-16 sm:px-10 lg:px-[100px]">
        <div className="mx-auto max-w-3xl">
          <p className="text-[15px] leading-[1.9] text-gray-text">
            <L s={COPY.intro} isEn={isEn} />
          </p>

          <div className="mt-12 space-y-10">
            {COPY.sections.map((section) => (
              <div key={section.heading.en}>
                <h2 className="font-primary text-[1.3rem] font-normal text-green-dark">
                  <L s={section.heading} isEn={isEn} />
                </h2>
                <p className="mt-3 whitespace-pre-line text-[14px] leading-[1.9] text-gray-text">
                  <L s={section.body} isEn={isEn} />
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
