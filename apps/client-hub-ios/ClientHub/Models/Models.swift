import Foundation

// Codable mirrors of the api's JSON (packages/trpc/src/routers/owner-app.ts + loyalty.ts).

struct AppUser: Codable, Equatable {
    let id: String
    let name: String?
    let email: String
    let isAdmin: Bool?
}

struct PlanLabel: Codable, Equatable { let key: String; let label: String }

struct ProjectLoyalty: Codable, Equatable {
    /// draft (never published) · live · paused
    let state: String
    let tier: String?
    let stampsRequired: Int
    let rewardText: String
}

struct Project: Codable, Identifiable, Equatable {
    let id: String
    let name: String
    let shortName: String
    let domain: String?
    let websiteUrl: String?
    let logoUrl: String?
    let plan: PlanLabel
    let role: String
    let canEdit: Bool
    let loyalty: ProjectLoyalty
}

struct ProjectsResponse: Codable { let user: AppUser; let projects: [Project] }

struct WebsiteStatus: Codable, Equatable { let domain: String; let up: Bool; let httpStatus: Int?; let checkedAt: Double }
struct GoogleRating: Codable, Equatable { let rating: Double?; let userRatingCount: Int? }

struct Business: Codable, Equatable {
    let name: String
    let phone: String?
    let address: String?
    let hours: String?
    let websiteUrl: String?
    let logoUrl: String?
    let googlePlaceId: String?
    let reviewUrl: String?
    let mapsUrl: String?
    let hubUrl: String
    let plan: PlanLabel
    let website: WebsiteStatus?
    let google: GoogleRating?
    let canEdit: Bool
}

struct LoyaltyDesign: Codable, Equatable {
    let cardName: String
    let stampsRequired: Int
    let rewardText: String
    let cardColor: String
    let accent: String
    let stampIcon: String
    let logoUrl: String?
    let businessName: String
    /// Wallet card style: clean | photo | bold | poster (nil from an older api = clean).
    var cardStyle: String? = nil
    var coverUrl: String? = nil
    var posterUrl: String? = nil
}

struct LoyaltyLimits: Codable, Equatable { let members: Int?; let locations: Int; let geo: Bool; let messages: Bool }
struct TodayCounts: Codable, Equatable { let stamps: Int; let redeems: Int; let joins: Int }

struct LoyaltyOverview: Codable, Equatable {
    let state: String
    let enabled: Bool
    let design: LoyaltyDesign
    let tier: String?
    let free: Bool
    let isAdmin: Bool
    let limits: LoyaltyLimits
    let members: Int
    let joinUrl: String
    let plansUrl: String
    let designUrl: String
    let today: TodayCounts
    let canEdit: Bool
}

/// loyalty.members.list row / loyalty.members.act result.
struct MemberRow: Codable, Identifiable, Equatable {
    let id: String
    let leadId: Int?
    let name: String
    let email: String
    let phone: String?
    let birthday: String?
    var stamps: Int
    var rewardsEarned: Int
    var rewardsRedeemed: Int
    let serial: String
    let walletStatus: String
    let source: String
    var lastVisitAt: Date?
    let createdAt: Date
}

struct FilterCounts: Codable, Equatable { let all: Int; let ready: Int; let close: Int; let lapsed: Int }

struct MembersPage: Codable, Equatable {
    let required: Int
    let total: Int
    let readyNow: Int
    let counts: FilterCounts
    let last30: TodayCounts
    let hasMore: Bool
    let rows: [MemberRow]
}

struct MemberActivity: Codable, Identifiable, Equatable { let id: Int; let type: String; let source: String; let at: Date; let undone: Bool }
struct MemberDetail: Codable, Equatable { let member: MemberRow; let activity: [MemberActivity] }

struct Undoable: Codable, Equatable { let id: Int; let type: String }

/// ownerApp.loyalty.lookup / addMember.member (the scanner's view of a member).
struct ScanMember: Codable, Identifiable, Equatable {
    let id: String
    let name: String
    var stamps: Int
    let required: Int
    let rewardText: String
    var rewardsRedeemed: Int
    var full: Bool
    var lastVisitAt: Date?
    var undoable: Undoable?
    let email: String
    let phone: String?
    let serial: String
    let walletStatus: String
    let createdAt: Date
}

/// `existed`: the customer scanned the Join QR but already had a card (older builds of the api leave it out).
struct Signup: Codable, Identifiable, Equatable { let id: String; let name: String; let stamps: Int; let createdAt: Date; var existed: Bool? }
struct Signups: Codable, Equatable { let now: Date; let rows: [Signup] }

struct AddMemberResult: Codable, Equatable { let existed: Bool; let member: ScanMember; let cardUrl: String; let applePassUrl: String? }

// MARK: - Inputs

struct ProjectInput: Encodable { let projectId: String }
struct OverviewInput: Encodable { let projectId: String; let tz: String }
struct MembersListInput: Encodable { let projectId: String; let filter: String; let search: String?; let page: Int }
struct MemberInput: Encodable { let projectId: String; let memberId: String }
struct ActInput: Encodable { let projectId: String; let memberId: String; let action: String }
struct LookupInput: Encodable { let projectId: String; let serial: String }
/// `session`: the id this screen put in its QR link (`?s=`), so only the customer who scanned it comes back.
struct SignupsInput: Encodable { let projectId: String; let since: Date; var session: String? }
struct AddMemberInput: Encodable { let projectId: String; let name: String; let email: String; let phone: String? }

extension MemberRow {
    var initials: String { String(name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased() }
}
extension ScanMember {
    var firstName: String { name.split(separator: " ").first.map(String.init) ?? name }
}
