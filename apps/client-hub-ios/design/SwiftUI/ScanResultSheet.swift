import SwiftUI

/// Shown over the camera after a card is found. iOS 26 presents it as the floating inset sheet automatically
/// with .presentationDetents([.medium]); Classic gets the standard sheet.
struct ScanResultSheet: View {
    let program: LoyaltyProgram
    @State var member: Member
    var onScanAgain: () -> Void
    @State private var lastEventId: String?
    @State private var undoVisible = false
    @State private var added = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Label(added > 0 ? "Stamp added" : "Card found", systemImage: "checkmark")
                .font(.subheadline.weight(.semibold)).foregroundStyle(.green)
            HStack(spacing: 14) {
                Circle().fill(Color(hex: "#7A3E5B")).frame(width: 50, height: 50)
                    .overlay(Text(String(member.name.prefix(1))).font(.title3.weight(.semibold)).foregroundStyle(.white))
                VStack(alignment: .leading, spacing: 2) {
                    Text(member.name).font(.title2.weight(.bold))
                    Text("Last visit 1 day ago").font(.subheadline).foregroundStyle(.secondary)
                }
            }
            PassCardView(program: program, memberName: member.name, stamps: member.stamps)

            if member.stamps >= program.stampsToFill {
                PrimaryButton(title: "Give reward", systemImage: "gift") { Task { await giveReward() } }
            } else {
                PrimaryButton(title: "Add a stamp", systemImage: "plus") { Task { await addStamp() } }
            }
            HStack {
                Button("Not \(member.name.split(separator: " ").first ?? "")? Scan again", action: onScanAgain)
                Spacer()
                if undoVisible { SecondaryButton(title: "Undo", systemImage: "arrow.uturn.backward") { Task { await undo() } }.transition(.opacity) }
            }
        }
        .padding(.horizontal, 18).padding(.top, 8)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .sensoryFeedback(.success, trigger: added)
    }

    private func addStamp() async {
        withAnimation(.spring(response: 0.5, dampingFraction: 0.68)) { member.stamps += 1 }   // optimistic
        added += 1
        // let r = try await api.stamp(member.id); lastEventId = r.eventId   (roll back + toast on failure)
        showUndo()
    }
    private func giveReward() async {
        withAnimation(.smooth) { member.stamps = 0; member.rewardsUsed += 1 }
        added += 1; showUndo()
    }
    private func undo() async {
        // try await api.undo(lastEventId)
        withAnimation(.easeOut(duration: 0.2)) { member.stamps = max(0, member.stamps - 1) }
        undoVisible = false
    }
    private func showUndo() {
        withAnimation { undoVisible = true }
        Task { try? await Task.sleep(for: .seconds(5)); withAnimation(.easeOut(duration: 0.25)) { undoVisible = false } }
    }
}
