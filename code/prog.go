package main

import "fmt"

// Opcje
// 1. Po prostu czytamy stan sasiadow
// 2. Symulujemy broadcast synchronicznie jednym procesem z maina
// 3. Jakoś wymieniamy wiadomości między goroutynami aby zrobić broadcast

type State struct {
	selected bool
}

type Node struct {
	id        int
	state     State
	nbhdState map[int]State
}

func main() {
	fmt.Println("xd")

}
