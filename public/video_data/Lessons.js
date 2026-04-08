// Each lesson needs a `supabasePath` — the file path within the "videos" bucket in Supabase Storage.
// Example: if you uploaded "lesson1.mp4" to the root of the bucket, use supabasePath: "lesson1.mp4"
// Example: if you uploaded to a folder, use supabasePath: "english/lesson1.mp4"

const lessons = [
  {
    id: 1,
    title: "At the Lake",
    description: "At the Lake lesson by Mi",
    category: "Speaking",
    ageGroup: "4-6",
    duration: "7 min 11 sec",
    level: "Beginner",
    color: "#FEF3C7",
    accentColor: "#F59E0B",
    supabasePath: "at_the_lake.mp4", // replace with actual path in the "videos" bucket
  },
];

export default lessons;
