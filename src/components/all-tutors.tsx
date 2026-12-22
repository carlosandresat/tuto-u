import { getRatedTutors } from "@/data/ratings";
import { TutorCard } from "@/components/tutor-card";

export async function AllTutors() {
  const tutorList = await getRatedTutors();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-6 max-w-screen-2xl mt-6 w-full">
      {tutorList.map((tutor, index) => (
        <TutorCard
          id={tutor.id}
          tutor={tutor.tutor}
          rating={tutor.rating}
          pic_url={
            tutor.pic_url !== null
              ? `${process.env.NEXT_PUBLIC_BLOB_STORAGE_URL}/profile-pictures/${tutor.pic_url}`
              : "/photos/placeholder.jpg"
          }
          nreviews={tutor.nreviews}
          isMentor={tutor.isMentor}
          key={index}
        />
      ))}
    </div>
  );
}
