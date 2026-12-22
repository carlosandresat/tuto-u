import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { TutorCard } from "@/components/tutor-card";
import { getRatedTutors } from "@/data/ratings";

export async function TutorsCarousel() {
  const tutorList = await getRatedTutors();

  return (
    <Carousel
      opts={{
        align: "start",
      }}
      className="w-full px-6 2xl:px-0 max-w-screen-2xl mt-6"
    >
      <CarouselContent>
        {tutorList.map((tutor) => (
          <CarouselItem
            key={tutor.tutor}
            className="md:basis-1/2 lg:basis-1/3 xl:basis-1/4"
          >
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
            />
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious className="-left-6 2xl:-left-12" />
      <CarouselNext className="-right-6 2xl:-right-12" />
    </Carousel>
  );
}
