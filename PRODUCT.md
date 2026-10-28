# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
아이디어 기획자 및 개발자/연구자. 브레인스토밍, 개념 연결, 코드 프로토타이핑(JS 샌드박스) 및 멀티미디어 레퍼런스(이미지, 영상, PDF)를 한 공간에서 시각적으로 구조화하고 탐색하는 작업을 수행합니다.

## Product Purpose
머릿속의 파편화된 생각과 기술적 아이디어를 2D 무한 캔버스 상에서 빠르게 포획하고, 카드 간 도킹 결합 및 계층적 서브캔버스를 통해 고밀도의 구조화된 아이디어 체계로 발전시킬 수 있도록 돕습니다. 성공은 산발적인 아이디어가 자연스럽게 연결되고 실행 가능한 프로토타입으로 구체화되는 것입니다.

## Positioning
기존의 단순 화이트보드(Miro, FigJam)나 텍스트 위주 지식베이스(Obsidian, Notion)와 달리, 무한 계층 서브캔버스(메인 바다와 섬), 카드 간 자석 결합(도킹 스택), 라이브 JavaScript 샌드박스 실행, 그리고 서로 다른 캔버스 간 아이디어를 실시간 동기화하는 심볼릭 링크 메커니즘을 유기적으로 결합한 공간 기반 고밀도 사고 캔버스입니다.

## Operating Context
- 빠른 생각 캡처: 랜딩 화면(`LandingCapture`) 및 단축키 퀵 캡처 바(`QuickCaptureBar`)를 통한 신속한 기록
- 공간적 탐색 및 연결: 2D 무한 캔버스(`AtollCanvas`), 4방향 포트 베지에 와이어 연결, Alt/Shift 드래그 스택 분리
- 계층적 사고 확장: 카드 더블클릭/포털 캡슐을 통한 하위 페이지(서브캔버스) 진입 및 상위 복귀(Breadcrumb)
- 아이디어 보관 및 재활용: 풍선 보관소(`BalloonVault`)를 통한 임시 보관 및 언제든지 원하는 위치로의 복원

## Capabilities and Constraints
- 노드 타입: 메모(`memo`), 실행형 코드 샌드박스(`code`), 실시간 결과 프리뷰(`preview`), 서브캔버스 포털(`capsule`/`subcanvas`), 미디어(`image`, `video`, `pdf`)
- 도킹 & 스택: 카드 간 근접 시 자동 자석 결합(스택화)되어 함께 이동, Alt/Shift 드래그 또는 언링크 버튼으로 개별 분리
- 심볼릭 링크: 다른 캔버스나 메인 바다로 링크 전송 시 제목, 본문, 미디어 URL 실시간 양방향 동기화; 원본 삭제 시 독립 노드로 안전 승격
- 기술 스택 & 런타임 제약: React 19, TypeScript, Vite, Tailwind CSS v4, @xyflow/react, Vaul (Drawer), Radix UI; 로컬 스토리지 기반 상태 보존; 외부 API 종속성 없는 클라이언트 사이드 단독 실행

## Brand Commitments
- 이름: Atoll (환초/산호섬 - 바다 위에 떠 있는 아이디어 섬들의 군도)
- 메시지: "어떤 생각이든 자유롭게 기록하고 연결하세요"
- 시각적 분위기: 신뢰감 있는 슬레이트 네이비(#27374D), 차분한 스틸 블루(#526D82, #9DB2BF), 부드러운 오프화이트(#F8FAFC)와 라이트 그레이(#DDE6ED)

## Evidence on Hand
- 완전한 동작 코드베이스 및 344개의 전수 검증 통과 단위/통합 테스트 스위트 (`tests/`)
- 핵심 인터랙션 컴포넌트: `LandingCapture`, `AtollCanvas`, `CustomNode`, `BalloonVault`, `QuickCaptureBar`, `TopNavbar`

## Product Principles
1. **Low Friction, Instant Capture**: 생각의 흐름을 방해하지 않는 즉각적인 캡처와 최소한의 폼 요소.
2. **Spatial Density & Hierarchy**: 평면적 나열에 머물지 않고 도킹 스택과 서브캔버스를 통해 깊이 있는 사고 구조화 제공.
3. **Executable Thought**: 메모에서 머물지 않고 실제 실행 가능한 코드와 프리뷰를 블록으로 연결하여 실체화.
4. **Resilient Association**: 심볼릭 링크와 보관소(Vault)를 통해 생각의 파편이 유실되지 않고 유연하게 재조합됨.

## Accessibility & Inclusion
- 키보드 단축키 지원(QuickCapture, 캔버스 이동, 노드 제어) 및 모바일 반응형 FAB/Drawer 지원
- 텍스트 입력창 자동 포커스 및 스크린 리더 친화적 시맨틱 라벨링
