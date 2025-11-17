import fitz  # PyMuPDF
import sys
import os
import json

def extract_pdf_data(pdf_path, book_id):
    """
    Extracts all word and image data from a PDF.
    Returns:
      (words_list, images_list, image_output_dir)
    """
    
    all_words_data = []
    all_images_data = []
    
    # --- 1. Create an output directory for images ---
    image_output_dir = f"extracted_data/{book_id}_images"
    os.makedirs(image_output_dir, exist_ok=True)
    
    print(f"Opening PDF: {pdf_path}")
    try:
        doc = fitz.open(pdf_path)
    except Exception as e:
        print(f"Error opening PDF: {e}")
        return None, None, None

    print(f"Processing {len(doc)} pages...")

    # --- 2. Loop through pages ---
    for page_num in range(len(doc)):
        page = doc.load_page(page_num)
        
        # --- 3. Process TEXT ---
        word_list = page.get_text("words")
        
        for i, w in enumerate(word_list):
            word_data = {
                "bookId": book_id,
                "pageNumber": page_num + 1,
                "wordText": w[4],
                "x_start": round(w[0], 2),
                "y_start": round(w[1], 2),
                "x_end": round(w[2], 2),
                "y_end": round(w[3], 2),
                "wordOrderOnPage": i
            }
            all_words_data.append(word_data)

        # --- 4. Process IMAGES ---
        image_list = page.get_images(full=True)

        for img_index, img_info in enumerate(image_list):
            xref = img_info[0]
            
            try:
                base_image = doc.extract_image(xref)
            except Exception as e:
                print(f"Warning: Could not extract image on page {page_num + 1}. Skipping. Error: {e}")
                continue

            image_bytes = base_image["image"]
            image_ext = base_image["ext"]
            
            bbox = page.get_image_bbox(img_info)
            
            image_filename = f"page_{page_num + 1}_img_{img_index}.{image_ext}"
            image_save_path = os.path.join(image_output_dir, image_filename)
            
            with open(image_save_path, "wb") as f:
                f.write(image_bytes)

            image_data = {
                "bookId": book_id,
                "pageNumber": page_num + 1,
                "x_start": round(bbox.x0, 2),
                "y_start": round(bbox.y0, 2),
                "x_end": round(bbox.x1, 2),
                "y_end": round(bbox.y1, 2),
                "local_image_path": image_save_path,
                "alt_text": None
            }
            all_images_data.append(image_data)

    doc.close()
    print("Processing complete.")
    return all_words_data, all_images_data, image_output_dir


# === MAIN EXECUTION ===
if __name__ == "__main__":
    

    pdf_file_path = "/Users/ahmedismail/Downloads/raz_li24_100thday_clr_ds.pdf"
    book_id_name = "The 100th Day"

    words_data, images_data, image_output_dir = extract_pdf_data(pdf_file_path, book_id_name)

    if words_data is not None and images_data is not None:
        
        # --- Save outputs ---
        words_output_path = f"extracted_data/{book_id_name}_words.json"
        images_output_path = f"extracted_data/{book_id_name}_images.json"

        with open(words_output_path, 'w') as f:
            json.dump(words_data, f, indent=2)
        print(f"Successfully saved {len(words_data)} words to {words_output_path}")

        with open(images_output_path, 'w') as f:
            json.dump(images_data, f, indent=2)
        print(f"Successfully saved {len(images_data)} images to {images_output_path}")

        print(f"\nImage files saved in: {image_output_dir}/")
