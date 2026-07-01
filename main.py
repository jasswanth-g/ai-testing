from google import genai

def main():

    client = genai.Client()

    stream = client.interactions.create(
    model="gemini-3.5-flash",
    input="Explain how AI works",
    stream=True
    )
    
    for event in stream:
        print(event)


if __name__ == "__main__":
    main()
