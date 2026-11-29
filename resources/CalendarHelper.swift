// Reads today's timed events with EventKit and writes them as JSON to the path in argv[1].
// Built on first use by the app (src/main/reminders.ts) into a tiny background .app so macOS
// asks for Calendar access once, under its own name.
import EventKit
import Foundation

let outPath = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "/dev/stdout"
let out = URL(fileURLWithPath: outPath)

func write(_ obj: [String: Any]) {
  if let data = try? JSONSerialization.data(withJSONObject: obj) { try? data.write(to: out) }
}

let store = EKEventStore()
let done = DispatchSemaphore(value: 0)
var granted = false
store.requestFullAccessToEvents { ok, _ in
  granted = ok
  done.signal()
}
done.wait()

guard granted else {
  write(["error": "denied"])
  exit(0)
}

let cal = Calendar.current
let start = cal.startOfDay(for: Date())
let end = cal.date(byAdding: .day, value: 1, to: start)!
let iso = ISO8601DateFormatter()
let events = store.events(matching: store.predicateForEvents(withStart: start, end: end, calendars: nil))
  .filter { !$0.isAllDay && $0.availability != .free }
  .map { ["start": iso.string(from: $0.startDate), "end": iso.string(from: $0.endDate)] }
write(["events": events])
